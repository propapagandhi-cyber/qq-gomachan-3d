import test from "node:test";
import assert from "node:assert/strict";
import {
  createInitialState,
  normalizeState,
  applyTimePassage,
  interactWithPart,
  feedGomachan,
  evaluateEvolution,
  triggerRandomEvent,
  getStatusSummary
} from "../src/core.js";
import {
  encodeBackupCode,
  decodeBackupData,
  chooseBetterSave
} from "../src/storage.js";
import { VOICE_CLIPS, CLIP_VARIANTS, computePlaybackRate, pickClipForCryType, getAudioClipUrl } from "../src/sound.js";

test("createInitialState initializes Gomachan with healthy fullness and mood", () => {
  const t0 = Date.UTC(2026, 10, 28, 0, 0, 0);
  const state = createInitialState(t0);
  assert.equal(state.fullness, 75);
  assert.equal(state.mood, 80);
  assert.equal(state.form, "baby");
  assert.equal(state.colorVariant, "white");
  assert.equal(state.voiceVariant, "normal");
});

test("applyTimePassage decreases fullness and mood over hours", () => {
  const t0 = Date.UTC(2026, 10, 28, 0, 0, 0);
  const state = createInitialState(t0);
  const twoHoursLater = t0 + 2 * 60 * 60 * 1000;
  const next = applyTimePassage(state, twoHoursLater);

  assert.equal(next.fullness, 55); // 75 - 2 * 10
  assert.equal(next.mood, 64);     // 80 - 2 * 8
});

test("interactWithPart increases mood, affection, and records body part stats", () => {
  const t0 = Date.UTC(2026, 10, 28, 0, 0, 0);
  const state = createInitialState(t0);

  const { state: afterBelly, reaction } = interactWithPart(state, "belly", "stroke", t0 + 1000, 0.1);
  assert.equal(afterBelly.mood, 90);
  assert.ok(afterBelly.affection > state.affection);
  assert.equal(afterBelly.careStats.bellyPets, 1);
  assert.equal(reaction.rollBelly, true);
});

test("feedGomachan restores fullness and mood and tracks food category", () => {
  const t0 = Date.UTC(2026, 10, 28, 0, 0, 0);
  let state = createInitialState(t0);
  state.fullness = 25; // Hungry

  const { state: fedState, feedResult } = feedGomachan(state, "fish", t0 + 5000);
  assert.equal(fedState.fullness, 60); // 25 + 35
  assert.equal(fedState.careStats.healthyFeeds, 1);
  assert.equal(feedResult.cryType, "eating");
});

test("evaluateEvolution branches to angel, delinquent, or chubby based on care style", () => {
  const base = createInitialState();

  // 1. Loving care -> angel
  const lovingState = {
    ...base,
    affection: 60,
    careStats: {
      ...base.careStats,
      headPets: 12,
      bellyPets: 8,
      healthyFeeds: 5
    }
  };
  const evoAngel = evaluateEvolution(lovingState);
  assert.equal(evoAngel.canEvolve, true);
  assert.equal(evoAngel.recommendedForm, "angel");

  // 2. Tail pokes + snacks + hunger -> delinquent
  const wildState = {
    ...base,
    affection: 55,
    careStats: {
      ...base.careStats,
      tailPokes: 10,
      snackFeeds: 6,
      hungryMinutes: 60
    }
  };
  const evoDelinquent = evaluateEvolution(wildState);
  assert.equal(evoDelinquent.canEvolve, true);
  assert.equal(evoDelinquent.recommendedForm, "delinquent");

  // 3. Overfeeding -> chubby
  const overfedState = {
    ...base,
    affection: 55,
    careStats: {
      ...base.careStats,
      healthyFeeds: 6,
      overfeeds: 5
    }
  };
  const evoChubby = evaluateEvolution(overfedState);
  assert.equal(evoChubby.canEvolve, true);
  assert.equal(evoChubby.recommendedForm, "chubby");
});

test("triggerRandomEvent changes color or voice and sets activeEventBanner", () => {
  const state = createInitialState();
  const { state: afterColor } = triggerRandomEvent(state, 0.05);
  assert.equal(afterColor.colorVariant, "sakura");
  assert.ok(afterColor.activeEventBanner.includes("さくらピンク"));

  const { state: afterVoice } = triggerRandomEvent(state, 0.65);
  assert.equal(afterVoice.voiceVariant, "fairy");
});

test("getStatusSummary reflects hungry state accurately", () => {
  const state = createInitialState();
  state.fullness = 20;
  const summary = getStatusSummary(state);
  assert.equal(summary.statusTag, "おなかすいた");
});

test("normalizeState safely migrates legacy schema v1 saves and invalid fields", () => {
  const t0 = Date.UTC(2026, 10, 28, 0, 0, 0);
  const legacy = {
    schema: 1,
    fullness: 120,
    mood: -10,
    form: "unknown_form",
    colorVariant: "sakura",
    careStats: { headPets: 5 }
  };
  const migrated = normalizeState(legacy, t0);
  assert.equal(migrated.schema, 2);
  assert.equal(migrated.fullness, 100);
  assert.equal(migrated.mood, 0);
  assert.equal(migrated.form, "baby");
  assert.equal(migrated.colorVariant, "sakura");
  assert.equal(migrated.careStats.headPets, 5);
  assert.equal(migrated.careStats.bellyPets, 0);
});

test("evaluateEvolution blocks evolution before 45 affection", () => {
  const base = createInitialState();
  base.affection = 20;
  const evo = evaluateEvolution(base);
  assert.equal(evo.canEvolve, false);
  assert.equal(evo.recommendedForm, "baby");
});

test("encodeBackupCode and decodeBackupData roundtrip state safely", () => {
  const t0 = Date.UTC(2026, 10, 28, 3, 0, 0);
  const state = createInitialState(t0);
  state.affection = 88;
  state.form = "angel";
  state.colorVariant = "sakura";
  state.careStats.bellyPets = 14;

  const code = encodeBackupCode(state);
  assert.ok(code.startsWith("GOMA1:"));

  const restored = decodeBackupData(code, t0);
  assert.equal(restored.affection, 88);
  assert.equal(restored.form, "angel");
  assert.equal(restored.colorVariant, "sakura");
  assert.equal(restored.careStats.bellyPets, 14);

  // Raw JSON file format also supported
  const fromJson = decodeBackupData(JSON.stringify(state), t0);
  assert.equal(fromJson.affection, 88);

  // Invalid strings throw friendly errors
  assert.throws(() => decodeBackupData(""), /空/);
  assert.throws(() => decodeBackupData("GOMA1:!!!invalid"), /正しくありません|失敗/);
  assert.throws(() => decodeBackupData('{"hello":"world"}'), /セーブデータではありません/);
});

test("chooseBetterSave recovers from IndexedDB mirror when localStorage is missing or older", () => {
  const older = { lastUpdatedAt: 1000, affection: 10 };
  const newer = { lastUpdatedAt: 2000, affection: 25 };

  assert.equal(chooseBetterSave(null, newer), newer);
  assert.equal(chooseBetterSave(older, newer), newer);
  assert.equal(chooseBetterSave(newer, older), newer);
  assert.equal(chooseBetterSave(null, null), null);
});

test("VOICE_CLIPS and computePlaybackRate provide bounded cute pitch adjustments", () => {
  assert.ok(VOICE_CLIPS.includes("happy_long"));
  assert.ok(VOICE_CLIPS.includes("happy_long_2"));
  assert.ok(VOICE_CLIPS.includes("eating"));
  assert.equal(computePlaybackRate({ form: "baby", voiceVariant: "normal" }), 1.0);
  const fairyRate = computePlaybackRate({ form: "angel", voiceVariant: "fairy" });
  const huskyRate = computePlaybackRate({ form: "delinquent", voiceVariant: "husky" });
  assert.ok(fairyRate > 1.05 && fairyRate <= 1.28);
  assert.ok(huskyRate >= 0.76 && huskyRate < 0.95);
});

test("pickClipForCryType rotates variants and falls back safely for unknown cry types", () => {
  assert.equal(pickClipForCryType("happy_long", "happy_long", 0.0), "happy_long_2");
  assert.equal(pickClipForCryType("happy_long", "happy_long_2", 0.0), "happy_long");
  assert.ok(CLIP_VARIANTS.idle_qq.includes(pickClipForCryType("idle_qq", null, 0.5)));
  assert.equal(pickClipForCryType("angel_joy", "angel_joy", 0.5), "angel_joy");
  assert.equal(pickClipForCryType("unknown_cry", null, 0.5), "cute_short");
  assert.ok(getAudioClipUrl("happy_long").startsWith("./audio/happy_long.mp3?"));
  assert.ok(getAudioClipUrl("sample_hau142").startsWith("./audio/legacy/sample_hau142.mp3?"));
});
