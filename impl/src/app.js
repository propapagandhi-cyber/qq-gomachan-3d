// Main UI & Application Controller for "さわれる！QQゴマちゃん 3D"

import {
  createInitialState,
  normalizeState,
  applyTimePassage,
  interactWithPart,
  feedGomachan,
  evaluateEvolution,
  triggerRandomEvent,
  getStatusSummary,
  EVOLUTION_FORMS,
  COLOR_VARIANTS,
  VOICE_VARIANTS,
  SEASON_ACCESSORIES
} from "./core.js";
import {
  readFromLocalStorage,
  readFromIndexedDB,
  saveStateDurable,
  chooseBetterSave,
  requestPersistentStorage,
  encodeBackupCode,
  decodeBackupData
} from "./storage.js";
import { GomachanSoundEngine } from "./sound.js?v=5";
import { Gomachan3DScene } from "./gomachan3d.js";

class GomachanApp {
  constructor() {
    this.sound = new GomachanSoundEngine();
    this.storageMeta = { supported: false, persisted: false, recoveredFromIdb: false };
    const { state, rawLocal } = this.loadStateSync();
    this.state = state;
    this.initialLocalRaw = rawLocal;

    this.initDOMElements();
    this.initAmbientDecor();
    this.scene = new Gomachan3DScene(this.canvas, {
      onPartInteract: (partId, actionType, clientX, clientY) => {
        this.handlePartInteraction(partId, actionType, clientX, clientY);
      },
      onCameraChange: () => {}
    });
    this.scene.setGameState(this.state);

    this.bindUIEvents();
    this.renderUI();
    this.startLoops();
    this.initDurableStorage();
  }

  loadStateSync() {
    const rawLocal = readFromLocalStorage();
    if (rawLocal) {
      const normalized = normalizeState(rawLocal, Date.now());
      return { state: applyTimePassage(normalized, Date.now()), rawLocal };
    }
    return { state: createInitialState(Date.now()), rawLocal: null };
  }

  async initDurableStorage() {
    // 1. Request persistent storage so Android Chrome doesn't evict data automatically
    const persistRes = await requestPersistentStorage();
    this.storageMeta.supported = persistRes.supported;
    this.storageMeta.persisted = persistRes.persisted;

    // 2. Check IndexedDB mirror to automatically recover if localStorage was wiped
    const idbRaw = await readFromIndexedDB();
    if (idbRaw) {
      const better = chooseBetterSave(this.initialLocalRaw, idbRaw);
      if (better === idbRaw) {
        const normalized = normalizeState(idbRaw, Date.now());
        this.state = applyTimePassage(normalized, Date.now());
        this.storageMeta.recoveredFromIdb = true;
        this.scene.setGameState(this.state);
        this.saveState();
        this.renderUI();
      } else {
        // Keep IndexedDB up to date with current localStorage state
        this.saveState();
      }
    } else if (this.initialLocalRaw) {
      // Seed IndexedDB mirror for existing players upgrading from v1
      this.saveState();
    }

    this.updateStorageStatusText();
  }

  saveState() {
    saveStateDurable(this.state);
  }

  initDOMElements() {
    this.ambientDecor = document.getElementById("ambient-decor");
    this.canvas = document.getElementById("gomachan-canvas");
    this.formBadge = document.getElementById("form-badge");
    this.fullnessVal = document.getElementById("fullness-val");
    this.fullnessBar = document.getElementById("fullness-bar");
    this.moodVal = document.getElementById("mood-val");
    this.moodBar = document.getElementById("mood-bar");
    this.affectionVal = document.getElementById("affection-val");
    this.eventBanner = document.getElementById("event-banner");
    this.eventBannerText = document.getElementById("event-banner-text");
    this.speechBubble = document.getElementById("speech-bubble");
    this.statusTag = document.getElementById("status-tag");
    this.bubbleText = document.getElementById("bubble-text");
    this.lastTouchPart = document.getElementById("last-touch-part");
    this.particleLayer = document.getElementById("particle-layer");
    this.modalBackdrop = document.getElementById("modal-backdrop");
    this.evoReasonText = document.getElementById("evo-reason-text");
    this.btnEvolveNow = document.getElementById("btn-evolve-now");
    this.careStatsGrid = document.getElementById("care-stats-grid");
    this.storageStatusText = document.getElementById("storage-status-text");
    this.restoreBox = document.getElementById("restore-box");
    this.restoreCodeInput = document.getElementById("restore-code-input");
    this.backupFeedback = document.getElementById("backup-feedback");
    this.inputBackupFile = document.getElementById("input-backup-file");
  }

  initAmbientDecor() {
    if (!this.ambientDecor) return;
    const count = 14;
    for (let i = 0; i < count; i++) {
      const flake = document.createElement("span");
      flake.className = "ambient-dot";
      const size = 6 + (i % 4) * 4;
      flake.style.width = `${size}px`;
      flake.style.height = `${size}px`;
      flake.style.left = `${(i * 7.4 + 3) % 96}%`;
      flake.style.animationDuration = `${9 + (i % 5) * 3}s`;
      flake.style.animationDelay = `${-(i * 1.3)}s`;
      flake.style.opacity = `${0.25 + (i % 3) * 0.14}`;
      this.ambientDecor.appendChild(flake);
    }
  }

  bindUIEvents() {
    // Top buttons
    document.getElementById("btn-cry").addEventListener("click", () => {
      const isHungry = this.state.fullness <= 30;
      this.sound.playCry(isHungry ? "hungry" : "happy_long", this.state);
      this.scene.triggerHappyReaction("head", false);
      this.spawnParticle(window.innerWidth * 0.5, window.innerHeight * 0.42, "キューキュー♪");
    });

    document.getElementById("btn-menu").addEventListener("click", () => {
      this.openModal();
    });

    document.getElementById("btn-close-modal").addEventListener("click", () => {
      this.modalBackdrop.classList.remove("open");
    });

    this.modalBackdrop.addEventListener("click", (e) => {
      if (e.target === this.modalBackdrop) {
        this.modalBackdrop.classList.remove("open");
      }
    });

    document.getElementById("btn-clear-event").addEventListener("click", () => {
      this.state.activeEventBanner = null;
      this.saveState();
      this.renderUI(false);
    });

    // Food buttons
    document.querySelectorAll(".food-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const foodId = btn.getAttribute("data-food");
        this.handleFeed(foodId, btn);
      });
    });

    // Modal controls
    this.btnEvolveNow.addEventListener("click", () => {
      const evo = evaluateEvolution(this.state);
      if (!evo.canEvolve) return;
      const targetForm = evo.recommendedForm;
      this.state.form = targetForm;
      const formObj = EVOLUTION_FORMS[targetForm];
      this.state.activeEventBanner = `進化イベント：「${formObj.name}」に進化したキュー！`;
      this.scene.setGameState(this.state);
      this.sound.playCry(targetForm === "delinquent" ? "delinquent_cool" : "angel_joy", this.state);
      this.saveState();
      this.renderUI();
      this.renderModalContent();
    });

    document.getElementById("btn-random-event").addEventListener("click", () => {
      const { state: nextState } = triggerRandomEvent(this.state);
      this.state = nextState;
      this.scene.setGameState(this.state);
      this.sound.playCry("happy_long", this.state);
      this.saveState();
      this.renderUI();
      this.renderModalContent();
    });

    document.getElementById("btn-sim-hungry").addEventListener("click", () => {
      const fourHoursLater = Date.now() + 4 * 60 * 60 * 1000;
      this.state = applyTimePassage(this.state, fourHoursLater);
      this.state.lastUpdatedAt = Date.now();
      this.scene.setGameState(this.state);
      this.sound.playCry("hungry", this.state);
      this.saveState();
      this.renderUI();
      this.renderModalContent();
    });

    const btnSoundToggle = document.getElementById("btn-sound-toggle");
    btnSoundToggle.addEventListener("click", () => {
      this.sound.setMuted(!this.sound.muted);
      btnSoundToggle.textContent = this.sound.muted ? "音声：OFF" : "音声：ON";
    });

    // Voice pitch audition buttons (Ver.5)
    const btnAudSoft = document.getElementById("btn-audition-soft");
    if (btnAudSoft) btnAudSoft.addEventListener("click", () => this.sound.playSampleClip("sample_soft132"));
    const btnAudHau = document.getElementById("btn-audition-hau");
    if (btnAudHau) btnAudHau.addEventListener("click", () => this.sound.playSampleClip("happy_long"));
    const btnAudHigh = document.getElementById("btn-audition-high");
    if (btnAudHigh) btnAudHigh.addEventListener("click", () => this.sound.playSampleClip("sample_high152"));

    // Data protection & backup controls
    document.getElementById("btn-copy-backup").addEventListener("click", async () => {
      const code = encodeBackupCode(this.state);
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(code);
          this.showBackupFeedback("引き継ぎコードをコピーしました！メモ帳やLINE Keepに貼って保管できます。", false);
          return;
        }
      } catch (_) {}
      // Fallback: show in textarea so user can copy manually
      this.restoreBox.classList.add("open");
      this.restoreCodeInput.value = code;
      this.restoreCodeInput.focus();
      this.restoreCodeInput.select();
      this.showBackupFeedback("下の枠にコードを表示しました。全選択してコピーして保管してください。", false);
    });

    document.getElementById("btn-toggle-restore").addEventListener("click", () => {
      const opening = !this.restoreBox.classList.contains("open");
      this.restoreBox.classList.toggle("open", opening);
      if (opening) {
        this.restoreCodeInput.value = "";
        this.restoreCodeInput.focus();
      }
    });

    document.getElementById("btn-apply-restore").addEventListener("click", () => {
      this.applyRestoredText(this.restoreCodeInput.value);
    });

    document.getElementById("btn-download-backup").addEventListener("click", () => {
      try {
        const now = new Date();
        const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
        const json = JSON.stringify(this.state, null, 2);
        const blob = new Blob([json], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `gomachan-backup-${stamp}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        this.showBackupFeedback(`バックアップファイル（gomachan-backup-${stamp}.json）を保存しました！`, false);
      } catch (_) {
        this.showBackupFeedback("ファイル保存に失敗しました。代わりに「引き継ぎコードをコピー」をお試しください。", true);
      }
    });

    document.getElementById("btn-upload-backup").addEventListener("click", () => {
      this.inputBackupFile.value = "";
      this.inputBackupFile.click();
    });

    this.inputBackupFile.addEventListener("change", async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        this.applyRestoredText(text);
      } catch (_) {
        this.showBackupFeedback("ファイルの読み込みに失敗しました。", true);
      }
    });
  }

  applyRestoredText(rawText) {
    try {
      const restored = decodeBackupData(rawText, Date.now());
      this.state = applyTimePassage(restored, Date.now());
      this.scene.setGameState(this.state);
      this.saveState();
      this.renderUI();
      this.renderModalContent();
      this.sound.playCry("happy_long", this.state);
      this.restoreBox.classList.remove("open");
      this.showBackupFeedback(`ゴマちゃんを復元しました！（なかよし度 ${this.state.affection} pt）`, false);
    } catch (err) {
      this.showBackupFeedback(err.message || "復元に失敗しました。", true);
    }
  }

  showBackupFeedback(msg, isError) {
    if (!this.backupFeedback) return;
    this.backupFeedback.textContent = msg;
    this.backupFeedback.classList.toggle("error", Boolean(isError));
  }

  updateStorageStatusText() {
    if (!this.storageStatusText) return;
    const persistLabel = this.storageMeta.persisted
      ? "永続化：保護済み（自動消去ブロックON）"
      : "永続化：標準（ホーム画面に追加すると保護が強化されます）";
    const recoveredNote = this.storageMeta.recoveredFromIdb ? " ／ 予備データから自動復旧しました！" : "";
    this.storageStatusText.textContent = `自動二重保存（端末＋IndexedDB）ON ／ ${persistLabel}${recoveredNote}`;
  }

  handlePartInteraction(partId, actionType, clientX, clientY) {
    const { state: nextState, reaction } = interactWithPart(this.state, partId, actionType);
    this.state = nextState;
    this.scene.setGameState(this.state);
    this.saveState();

    this.sound.playCry(reaction.cryType, this.state);

    this.lastTouchPart.textContent = `触った部位：${reaction.partLabel}（${actionType === "stroke" ? "なでなで" : "タッチ"}）`;
    this.setBubbleMessage(reaction.message);

    const icons = actionType === "stroke"
      ? ["♥ なでなで♪", "♥ キュ〜〜♪", "★ ごきげん+" + reaction.moodDelta]
      : ["♥ キュー♪", "♪ " + reaction.partLabel, "♥ +" + reaction.moodDelta];
    const label = icons[Math.floor(Math.random() * icons.length)];
    this.spawnParticle(clientX, clientY, label);

    this.renderUI(false);
  }

  handleFeed(foodId, btnElement) {
    const { state: nextState, feedResult } = feedGomachan(this.state, foodId);
    this.state = nextState;
    this.scene.setGameState(this.state);
    this.scene.triggerFeedAnimation(foodId);
    this.sound.playCry("eating", this.state);
    this.saveState();

    this.setBubbleMessage(feedResult.message);
    const rect = btnElement.getBoundingClientRect();
    this.spawnParticle(
      rect.left + rect.width / 2,
      rect.top,
      `もぐもぐ♪ まんぷく+${feedResult.fullnessDelta}`
    );

    this.renderUI(false);
  }

  setBubbleMessage(text) {
    this.bubbleText.textContent = text;
    this.speechBubble.classList.remove("pop");
    void this.speechBubble.offsetWidth;
    this.speechBubble.classList.add("pop");
  }

  spawnParticle(x, y, text) {
    const el = document.createElement("div");
    el.className = "touch-particle";
    el.textContent = text;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    this.particleLayer.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 1050);
  }

  renderUI(updateBubbleFromStatus = true) {
    const formCfg = EVOLUTION_FORMS[this.state.form] || EVOLUTION_FORMS.baby;
    this.formBadge.textContent = formCfg.badge.replace(/^[^\p{L}\p{N}]+/u, "");

    const fullness = Math.round(this.state.fullness);
    const mood = Math.round(this.state.mood);

    this.fullnessVal.textContent = `${fullness}%`;
    this.fullnessBar.style.width = `${fullness}%`;
    this.fullnessBar.style.backgroundColor =
      fullness <= 25 ? "#ff5c5c" : (fullness <= 50 ? "#ff9f43" : "#26c281");

    this.moodVal.textContent = `${mood}%`;
    this.moodBar.style.width = `${mood}%`;
    this.moodBar.style.backgroundColor =
      mood <= 30 ? "#6c8cff" : "#ff6b9d";

    this.affectionVal.textContent = `${this.state.affection || 0} pt`;

    if (this.state.activeEventBanner) {
      this.eventBanner.classList.add("active");
      this.eventBannerText.textContent = this.state.activeEventBanner;
    } else {
      this.eventBanner.classList.remove("active");
    }

    const summary = getStatusSummary(this.state);
    this.statusTag.textContent = summary.statusTag;
    this.statusTag.style.backgroundColor = summary.statusColor;
    if (updateBubbleFromStatus) {
      this.bubbleText.textContent = summary.bubbleText;
    }
  }

  openModal() {
    this.renderModalContent();
    this.updateStorageStatusText();
    this.modalBackdrop.classList.add("open");
  }

  renderModalContent() {
    const evo = evaluateEvolution(this.state);
    this.evoReasonText.textContent = evo.reason;
    this.btnEvolveNow.disabled = !evo.canEvolve;
    this.btnEvolveNow.textContent = evo.canEvolve
      ? `「${EVOLUTION_FORMS[evo.recommendedForm].name}」に進化する！`
      : "なかよし度 45pt で進化解放（下でいつでもプレビュー可）";

    const cs = this.state.careStats || {};
    this.careStatsGrid.innerHTML = "";
    const statItems = [
      ["あたま・お顔なで", `${(cs.headPets || 0) + (cs.facePets || 0)} 回`],
      ["おなかなでなで", `${cs.bellyPets || 0} 回`],
      ["せなかなでなで", `${cs.backPets || 0} 回`],
      ["しっぽツンツン", `${cs.tailPokes || 0} 回`],
      ["お魚・甘エビ", `${cs.healthyFeeds || 0} 回`],
      ["おやつ回数", `${cs.snackFeeds || 0} 回`]
    ];
    for (const [k, v] of statItems) {
      const div = document.createElement("div");
      div.className = "stat-chip";
      div.innerHTML = `<span>${k}</span><span>${v}</span>`;
      this.careStatsGrid.appendChild(div);
    }

    // Form switcher pills
    const formPills = document.getElementById("form-pills");
    formPills.innerHTML = "";
    Object.values(EVOLUTION_FORMS).forEach((f) => {
      const btn = document.createElement("button");
      btn.className = "choice-pill" + (this.state.form === f.id ? " active" : "");
      btn.textContent = f.name;
      btn.addEventListener("click", () => {
        this.state.form = f.id;
        this.scene.setGameState(this.state);
        this.sound.playCry(f.id === "delinquent" ? "delinquent_cool" : "happy_long", this.state);
        this.saveState();
        this.renderUI();
        this.renderModalContent();
      });
      formPills.appendChild(btn);
    });

    // Seasonal accessories
    const accPills = document.getElementById("accessory-pills");
    accPills.innerHTML = "";
    Object.values(SEASON_ACCESSORIES).forEach((a) => {
      const btn = document.createElement("button");
      btn.className = "choice-pill" + (this.state.accessory === a.id ? " active" : "");
      btn.textContent = a.name;
      btn.addEventListener("click", () => {
        this.state.accessory = a.id;
        this.scene.setGameState(this.state);
        this.saveState();
        this.renderUI();
        this.renderModalContent();
      });
      accPills.appendChild(btn);
    });

    // Color variants
    const colorPills = document.getElementById("color-pills");
    colorPills.innerHTML = "";
    Object.values(COLOR_VARIANTS).forEach((c) => {
      const btn = document.createElement("button");
      btn.className = "choice-pill" + (this.state.colorVariant === c.id ? " active" : "");
      btn.textContent = c.name;
      btn.addEventListener("click", () => {
        this.state.colorVariant = c.id;
        this.scene.setGameState(this.state);
        this.saveState();
        this.renderUI();
        this.renderModalContent();
      });
      colorPills.appendChild(btn);
    });

    // Voice variants
    const voicePills = document.getElementById("voice-pills");
    voicePills.innerHTML = "";
    Object.values(VOICE_VARIANTS).forEach((v) => {
      const btn = document.createElement("button");
      btn.className = "choice-pill" + (this.state.voiceVariant === v.id ? " active" : "");
      btn.textContent = v.name;
      btn.addEventListener("click", () => {
        this.state.voiceVariant = v.id;
        this.sound.playCry("cute_short", this.state);
        this.saveState();
        this.renderUI();
        this.renderModalContent();
      });
      voicePills.appendChild(btn);
    });
  }

  startLoops() {
    let lastTime = performance.now();
    const animate = (now) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      this.scene.render(dt);
      requestAnimationFrame(animate);
    };
    requestAnimationFrame(animate);

    // Periodic time decay check every 30 seconds
    setInterval(() => {
      this.state = applyTimePassage(this.state, Date.now());
      this.scene.setGameState(this.state);
      this.saveState();
      this.renderUI(false);
    }, 30000);

    // Occasional idle "Q-Q" vocalization every 14 seconds if user has interacted with audio
    setInterval(() => {
      if (this.sound.ctx && this.sound.ctx.state === "running" && !this.modalBackdrop.classList.contains("open")) {
        if (Math.random() < 0.45) {
          const isHungry = this.state.fullness <= 30;
          this.sound.playCry(isHungry ? "hungry" : "idle_qq", this.state);
        }
      }
    }, 14000);
  }
}

window.addEventListener("DOMContentLoaded", () => {
  window.gomachanApp = new GomachanApp();
});
