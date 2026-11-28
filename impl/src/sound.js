// Real Gomachan voice audio engine for "さわれる！QQゴマちゃん 3D"
// Plays hand-trimmed real baby-seal "キューキュー♪" MP3 clips via Web Audio API
// AudioBufferSourceNode for zero-latency mobile playback, smooth voice overlap handling,
// natural variation rotation, and expressive pitch/vibrato adjustments per evolution & voice variant.

import { EVOLUTION_FORMS, VOICE_VARIANTS } from "./config.js";

export const AUDIO_VERSION = "v7";

export function getAudioClipUrl(clipId) {
  const dir = clipId.startsWith("sample_") ? "./audio/legacy" : "./audio";
  return `${dir}/${clipId}.mp3?${AUDIO_VERSION}`;
}

export const VOICE_CLIPS = [
  "cute_short",
  "cute_short_2",
  "happy_long",
  "happy_long_2",
  "belly_joy",
  "belly_joy_2",
  "purr",
  "surprised",
  "hungry",
  "eating",
  "angel_joy",
  "delinquent_cool"
];

export const CLIP_VARIANTS = {
  cute_short: ["cute_short", "cute_short_2"],
  happy_long: ["happy_long", "happy_long_2"],
  belly_joy: ["belly_joy", "belly_joy_2"],
  purr: ["purr", "happy_long_2"],
  idle_qq: ["happy_long_2", "purr", "cute_short"]
};

/**
 * Picks a concrete audio clip ID for a given cryType, rotating away from the
 * immediately preceding clip when variants exist so repeated pets feel alive.
 */
export function pickClipForCryType(cryType = "cute_short", lastClip = null, randomVal = Math.random()) {
  const pool = CLIP_VARIANTS[cryType];
  if (pool && pool.length > 0) {
    const candidates = pool.length > 1 && lastClip ? pool.filter((id) => id !== lastClip) : pool;
    const list = candidates.length > 0 ? candidates : pool;
    return list[Math.floor(randomVal * list.length) % list.length];
  }
  if (VOICE_CLIPS.includes(cryType)) {
    return cryType;
  }
  return "cute_short";
}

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
    this.lastPlayedClip = null;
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
    const url = getAudioClipUrl(clipId);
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
    if (clipId === "legacy_sine") {
      this.playLegacySineSample();
      return;
    }
    if (clipId === "legacy_formant") {
      this.playLegacyFormantSample();
      return;
    }
    this.getDecodedBuffer(clipId).then((buf) => {
      if (this.muted || !buf) return;
      this.playBuffer(buf, { startDelay: 0, rate: 1.0, volume: 0.96, operaVibrato: false });
    });
  }

  /**
   * Ver.1 legacy pure Web Audio sine-wave cry for side-by-side comparison.
   */
  playLegacySineSample() {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterOut) return;
    const playOne = (delay, dur, f0, fPeak, fEnd) => {
      const t0 = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(f0, t0);
      osc.frequency.exponentialRampToValueAtTime(fPeak, t0 + dur * 0.32);
      osc.frequency.exponentialRampToValueAtTime(fEnd, t0 + dur);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.001, t0);
      env.gain.linearRampToValueAtTime(0.22, t0 + 0.03);
      env.gain.exponentialRampToValueAtTime(0.001, t0 + dur);

      osc.connect(env);
      env.connect(this.masterOut);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    };
    playOne(0, 0.22, 840, 1340, 1120);
    playOne(0.25, 0.34, 920, 1490, 1180);
  }

  /**
   * Ver.2 legacy Web Audio formant synth cry for side-by-side comparison.
   */
  playLegacyFormantSample() {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterOut) return;
    const real = new Float32Array(17);
    const imag = new Float32Array(17);
    for (let n = 1; n <= 16; n++) imag[n] = 1 / Math.pow(n, 1.45);
    const wave = ctx.createPeriodicWave(real, imag);

    const playOne = (delay, dur, f0, fPeak, fEnd) => {
      const t0 = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      osc.setPeriodicWave(wave);
      osc.frequency.setValueAtTime(f0, t0);
      osc.frequency.exponentialRampToValueAtTime(fPeak, t0 + dur * 0.34);
      osc.frequency.exponentialRampToValueAtTime(fEnd, t0 + dur);

      const f1 = ctx.createBiquadFilter();
      f1.type = "bandpass";
      f1.frequency.setValueAtTime(370, t0);
      f1.frequency.exponentialRampToValueAtTime(450, t0 + 0.07);
      f1.Q.setValueAtTime(3.6, t0);

      const f2 = ctx.createBiquadFilter();
      f2.type = "bandpass";
      f2.frequency.setValueAtTime(3050, t0);
      f2.frequency.exponentialRampToValueAtTime(1580, t0 + 0.07);
      f2.Q.setValueAtTime(4.8, t0);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.001, t0);
      env.gain.linearRampToValueAtTime(0.38, t0 + 0.02);
      env.gain.exponentialRampToValueAtTime(0.001, t0 + dur);

      osc.connect(f1);
      osc.connect(f2);
      f1.connect(env);
      f2.connect(env);
      env.connect(this.masterOut);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    };
    playOne(0, 0.17, 530, 730, 640);
    playOne(0.21, 0.27, 575, 800, 705);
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
      // Cheeky "キュァ！" then sweet dere "キュッ♪"
      const dereClip = pickClipForCryType("cute_short", this.lastPlayedClip);
      this.lastPlayedClip = dereClip;
      Promise.all([
        this.getDecodedBuffer("delinquent_cool"),
        this.getDecodedBuffer(dereClip)
      ]).then(([coolBuf, cuteBuf]) => {
        if (this.muted) return;
        if (coolBuf) {
          this.playBuffer(coolBuf, { startDelay: 0, rate: Math.min(1.05, rate), volume: 0.88, operaVibrato });
        }
        if (cuteBuf) {
          const delay = coolBuf ? Math.min(0.88, (coolBuf.duration / Math.max(0.8, rate)) * 0.78) : 0;
          this.playBuffer(cuteBuf, { startDelay: delay, rate: Math.min(1.20, rate * 1.08), volume: 0.96, operaVibrato });
        }
      });
    } else {
      const clipId = pickClipForCryType(cryType, this.lastPlayedClip);
      this.lastPlayedClip = clipId;
      const volume = cryType === "idle_qq" ? 0.62 : 0.95;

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
