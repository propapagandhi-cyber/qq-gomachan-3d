// Real anime-voice audio engine for "さわれる！QQゴマちゃん 3D"
// Plays pre-rendered cute baby-seal "キューキュー♪" MP3 clips (VOICEVOX:ずんだもん base)
// via Web Audio API AudioBufferSourceNode for zero-latency mobile playback, smooth voice
// overlap handling, and expressive pitch/vibrato adjustments per evolution & voice variant.

import { EVOLUTION_FORMS, VOICE_VARIANTS } from "./config.js";

export const AUDIO_VERSION = "v5";

export const VOICE_CLIPS = [
  "cute_short",
  "happy_long",
  "belly_joy",
  "purr",
  "surprised",
  "hungry",
  "eating",
  "angel_joy",
  "delinquent_cool"
];

/**
 * Computes natural playback rate for a given evolution form and voice variant.
 * Keeps pitch shifts within an adorable, natural vocal range.
 */
export function computePlaybackRate(state = {}, cryType = "cute_short") {
  const formCfg = EVOLUTION_FORMS[state.form] || EVOLUTION_FORMS.baby;
  const voiceCfg = VOICE_VARIANTS[state.voiceVariant] || VOICE_VARIANTS.normal;

  // Map config multipliers gently so real vocal recordings never sound distorted
  const formShift = 1 + (formCfg.pitchMultiplier - 1) * 0.45;
  const voiceShift = 1 + (voiceCfg.pitchOffset - 1) * 0.65;

  // Delinquent cool clip is already recorded in tsundere lower tone, so don't double-lower it
  const baseRate = cryType === "delinquent_cool" ? voiceShift : formShift * voiceShift;
  return Math.max(0.76, Math.min(1.28, baseRate));
}

export class GomachanSoundEngine {
  constructor() {
    this.ctx = null;
    this.masterOut = null;
    this.muted = false;
    this.rawBuffers = new Map();     // clipId -> Promise<ArrayBuffer | null>
    this.decodedBuffers = new Map(); // clipId -> AudioBuffer
    this.decodingMap = new Map();    // clipId -> Promise<AudioBuffer | null>
    this.activeSources = [];
    this.preloadRawAssets();
  }

  preloadRawAssets() {
    if (typeof fetch !== "function") return;
    for (const clipId of VOICE_CLIPS) {
      this.fetchRawBuffer(clipId);
    }
  }

  fetchRawBuffer(clipId) {
    if (this.rawBuffers.has(clipId)) {
      return this.rawBuffers.get(clipId);
    }
    const url = `./audio/${clipId}.mp3?${AUDIO_VERSION}`;
    const p = fetch(url, { cache: "no-cache" })
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .catch(() => null);
    this.rawBuffers.set(clipId, p);
    return p;
  }

  playSampleClip(clipId) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.stopActiveVoices();
    this.getDecodedBuffer(clipId).then((buf) => {
      if (this.muted || !buf) return;
      this.playBuffer(buf, { startDelay: 0, rate: 1.0, volume: 0.96, operaVibrato: false });
    });
  }

  ensureContext() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        const masterGain = this.ctx.createGain();
        masterGain.gain.setValueAtTime(0.92, this.ctx.currentTime);
        masterGain.connect(this.ctx.destination);
        this.masterOut = masterGain;

        // Kick off background decoding for all clips as soon as AudioContext exists
        for (const clipId of VOICE_CLIPS) {
          this.getDecodedBuffer(clipId);
        }
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  async getDecodedBuffer(clipId) {
    if (this.decodedBuffers.has(clipId)) {
      return this.decodedBuffers.get(clipId);
    }
    if (!this.ctx) return null;
    if (this.decodingMap.has(clipId)) {
      return this.decodingMap.get(clipId);
    }

    const p = (async () => {
      try {
        const raw = await this.fetchRawBuffer(clipId);
        if (!raw || !this.ctx) return null;
        // Slice copy because decodeAudioData detaches the ArrayBuffer
        const copy = raw.slice(0);
        const audioBuf = await this.ctx.decodeAudioData(copy);
        this.decodedBuffers.set(clipId, audioBuf);
        return audioBuf;
      } catch (_) {
        return null;
      }
    })();

    this.decodingMap.set(clipId, p);
    return p;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.muted) {
      this.stopActiveVoices();
    }
  }

  stopActiveVoices() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    for (const item of this.activeSources) {
      try {
        item.gain.gain.cancelScheduledValues(now);
        item.gain.gain.setValueAtTime(Math.max(0.001, item.gain.gain.value), now);
        item.gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.035);
        item.source.stop(now + 0.04);
        if (item.lfo) item.lfo.stop(now + 0.04);
      } catch (_) {}
    }
    this.activeSources = [];
  }

  playBuffer(audioBuf, { startDelay = 0, rate = 1.0, volume = 0.95, operaVibrato = false } = {}) {
    if (!this.ctx || !this.masterOut || !audioBuf || this.muted) return;

    const now = this.ctx.currentTime + startDelay;
    const source = this.ctx.createBufferSource();
    source.buffer = audioBuf;

    // Tiny natural living pitch variation (±2.5%) so repeated pets feel alive
    const organicRate = Math.max(0.74, Math.min(1.32, rate * (1 + (Math.random() - 0.5) * 0.05)));
    source.playbackRate.setValueAtTime(organicRate, now);

    let lfo = null;
    if (operaVibrato) {
      lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      lfo.frequency.setValueAtTime(5.8, now);
      lfoGain.gain.setValueAtTime(0.045, now);
      lfo.connect(lfoGain);
      lfoGain.connect(source.playbackRate);
      lfo.start(now);
    }

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, now);

    source.connect(gain);
    gain.connect(this.masterOut);

    const record = { source, gain, lfo };
    this.activeSources.push(record);
    source.onended = () => {
      this.activeSources = this.activeSources.filter((r) => r !== record);
      if (lfo) {
        try {
          lfo.stop();
        } catch (_) {}
      }
    };

    source.start(now);
  }

  /**
   * Plays a contextual Gomachan anime cry based on state (form & voiceVariant) and cryType.
   */
  playCry(cryType = "cute_short", state = {}) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    // Smoothly stop previous voice so rapid petting never stacks into noise
    this.stopActiveVoices();

    const rate = computePlaybackRate(state, cryType);
    const operaVibrato = state.voiceVariant === "opera";

    if (cryType === "delinquent_dere") {
      // Cheeky "キュァ！" then sweet dere "キュー♪"
      Promise.all([
        this.getDecodedBuffer("delinquent_cool"),
        this.getDecodedBuffer("cute_short")
      ]).then(([coolBuf, cuteBuf]) => {
        if (this.muted) return;
        if (coolBuf) {
          this.playBuffer(coolBuf, { startDelay: 0, rate: Math.min(1.05, rate), volume: 0.88, operaVibrato });
        }
        if (cuteBuf) {
          const delay = coolBuf ? Math.min(0.62, coolBuf.duration / Math.max(0.8, rate) + 0.05) : 0;
          this.playBuffer(cuteBuf, { startDelay: delay, rate: Math.min(1.22, rate * 1.12), volume: 0.96, operaVibrato });
        }
      });
    } else {
      let clipId = cryType;
      let volume = 0.95;
      if (cryType === "idle_qq") {
        clipId = "happy_long";
        volume = 0.56;
      } else if (!VOICE_CLIPS.includes(clipId)) {
        clipId = "cute_short";
      }

      this.getDecodedBuffer(clipId).then((buf) => {
        if (this.muted || !buf) return;
        this.playBuffer(buf, { startDelay: 0, rate, volume, operaVibrato });
      });
    }

    // Subtle haptics on Android / Pixel 10 if supported
    if (typeof navigator !== "undefined" && navigator.vibrate) {
      try {
        navigator.vibrate(cryType === "belly_joy" ? [16, 36, 22] : 12);
      } catch (_) {}
    }
  }
}
