// Web Audio API synthesizer for Gomachan's "Q-Q" (キューキュー) cries & sound effects.
// Generates warm, adorable baby harp seal vocalizations with soft consonant attack,
// natural pitch glides, formant filtering, and master dynamics protection.

import { EVOLUTION_FORMS, VOICE_VARIANTS } from "./config.js";

export class GomachanSoundEngine {
  constructor() {
    this.ctx = null;
    this.masterOut = null;
    this.noiseBuffer = null;
    this.muted = false;
  }

  ensureContext() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        // Master compressor + gentle lowpass so rapid taps never clip on phone speakers
        const compressor = this.ctx.createDynamicsCompressor();
        compressor.threshold.setValueAtTime(-16, this.ctx.currentTime);
        compressor.knee.setValueAtTime(18, this.ctx.currentTime);
        compressor.ratio.setValueAtTime(6, this.ctx.currentTime);
        compressor.attack.setValueAtTime(0.005, this.ctx.currentTime);
        compressor.release.setValueAtTime(0.12, this.ctx.currentTime);

        const warmth = this.ctx.createBiquadFilter();
        warmth.type = "lowpass";
        warmth.frequency.setValueAtTime(4200, this.ctx.currentTime);
        warmth.Q.setValueAtTime(0.6, this.ctx.currentTime);

        compressor.connect(warmth);
        warmth.connect(this.ctx.destination);
        this.masterOut = compressor;

        // Pre-bake a short white noise buffer for the soft "kyu" breathy consonant onset
        const len = Math.floor(this.ctx.sampleRate * 0.06);
        const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) {
          data[i] = (Math.random() * 2 - 1) * (1 - i / len);
        }
        this.noiseBuffer = buf;
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
  }

  /**
   * Plays a single adorable "Q" (キュー) vocal syllable with soft breathy attack and formant resonance.
   */
  playSyllable({
    startDelay = 0,
    duration = 0.25,
    startFreq = 860,
    peakFreq = 1360,
    endFreq = 1020,
    volume = 0.22,
    waveform = "sine",
    vibratoDepth = 16,
    vibratoRate = 12,
    shimmer = false,
    breathAttack = true
  }) {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterOut) return;

    const t0 = ctx.currentTime + startDelay;
    const tRise = t0 + duration * 0.30;
    const tHold = t0 + duration * 0.58;
    const tEnd = t0 + duration;

    // 1. Soft "k/ky" consonant breath onset so it sounds like "Kyu!" instead of a plain beep
    if (breathAttack && this.noiseBuffer) {
      const breath = ctx.createBufferSource();
      breath.buffer = this.noiseBuffer;

      const breathFilter = ctx.createBiquadFilter();
      breathFilter.type = "bandpass";
      breathFilter.frequency.setValueAtTime(Math.min(3400, peakFreq * 1.9), t0);
      breathFilter.Q.setValueAtTime(2.6, t0);

      const breathGain = ctx.createGain();
      breathGain.gain.setValueAtTime(0.001, t0);
      breathGain.gain.linearRampToValueAtTime(volume * 0.26, t0 + 0.012);
      breathGain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.048);

      breath.connect(breathFilter);
      breathFilter.connect(breathGain);
      breathGain.connect(this.masterOut);
      breath.start(t0);
      breath.stop(t0 + 0.055);
    }

    // 2. Main vocal oscillator with natural upward-then-gentle-release contour
    const osc = ctx.createOscillator();
    osc.type = waveform;
    osc.frequency.setValueAtTime(Math.max(100, startFreq), t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(100, peakFreq), tRise);
    osc.frequency.exponentialRampToValueAtTime(Math.max(100, peakFreq * 0.94), tHold);
    osc.frequency.exponentialRampToValueAtTime(Math.max(100, endFreq), tEnd);

    // 3. Soft overtone harmonic for cute baby-seal warmth
    const subOsc = ctx.createOscillator();
    subOsc.type = "triangle";
    subOsc.frequency.setValueAtTime(Math.max(140, startFreq * 1.5), t0);
    subOsc.frequency.exponentialRampToValueAtTime(Math.max(140, peakFreq * 1.5), tRise);
    subOsc.frequency.exponentialRampToValueAtTime(Math.max(140, endFreq * 1.5), tEnd);

    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.14, t0);

    // 4. Vibrato LFO (fades in slightly so the start is crisp and the tail is expressive)
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.setValueAtTime(vibratoRate, t0);
    lfoGain.gain.setValueAtTime(vibratoDepth * 0.3, t0);
    lfoGain.gain.linearRampToValueAtTime(vibratoDepth, tHold);
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    // 5. Vocal formant bandpass filter ("yu" vowel color)
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(Math.max(200, startFreq * 1.18), t0);
    filter.frequency.exponentialRampToValueAtTime(Math.max(250, peakFreq * 1.32), tRise);
    filter.frequency.exponentialRampToValueAtTime(Math.max(200, endFreq * 1.12), tEnd);
    filter.Q.setValueAtTime(1.45, t0);

    // 6. Smooth amplitude envelope
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.001, t0);
    env.gain.linearRampToValueAtTime(volume, t0 + Math.min(0.032, duration * 0.18));
    env.gain.setValueAtTime(volume * 0.88, t0 + duration * 0.65);
    env.gain.exponentialRampToValueAtTime(0.001, tEnd);

    osc.connect(filter);
    subOsc.connect(subGain);
    subGain.connect(filter);
    filter.connect(env);
    env.connect(this.masterOut);

    osc.start(t0);
    subOsc.start(t0);
    lfo.start(t0);

    osc.stop(tEnd + 0.025);
    subOsc.stop(tEnd + 0.025);
    lfo.stop(tEnd + 0.025);

    // 7. Angelic sparkle bell overtone
    if (shimmer) {
      const bell = ctx.createOscillator();
      const bellGain = ctx.createGain();
      bell.type = "sine";
      bell.frequency.setValueAtTime(peakFreq * 2.0, t0 + 0.02);
      bellGain.gain.setValueAtTime(0.001, t0 + 0.02);
      bellGain.gain.linearRampToValueAtTime(volume * 0.2, t0 + 0.05);
      bellGain.gain.exponentialRampToValueAtTime(0.001, tEnd + 0.14);
      bell.connect(bellGain);
      bellGain.connect(this.masterOut);
      bell.start(t0 + 0.02);
      bell.stop(tEnd + 0.16);
    }
  }

  /**
   * Plays a contextual Gomachan cry based on state (form & voiceVariant) and cryType.
   */
  playCry(cryType = "cute_short", state = {}) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const formCfg = EVOLUTION_FORMS[state.form] || EVOLUTION_FORMS.baby;
    const voiceCfg = VOICE_VARIANTS[state.voiceVariant] || VOICE_VARIANTS.normal;
    const pitch = formCfg.pitchMultiplier * voiceCfg.pitchOffset;
    const waveform = voiceCfg.waveform || "sine";
    const vibDepth = voiceCfg.vibratoDepth;
    const vibRate = voiceCfg.vibratoRate;
    const isAngel = state.form === "angel" || state.accessory === "santa";

    switch (cryType) {
      case "happy_long":
        // "キュー、キュ〜〜♪"
        this.playSyllable({
          startDelay: 0,
          duration: 0.22,
          startFreq: 840 * pitch,
          peakFreq: 1340 * pitch,
          endFreq: 1120 * pitch,
          waveform,
          vibratoDepth: vibDepth,
          vibratoRate: vibRate,
          shimmer: isAngel
        });
        this.playSyllable({
          startDelay: 0.25,
          duration: 0.36,
          startFreq: 920 * pitch,
          peakFreq: 1490 * pitch,
          endFreq: 1180 * pitch,
          waveform,
          vibratoDepth: vibDepth * 1.35,
          vibratoRate: vibRate,
          shimmer: isAngel
        });
        break;

      case "belly_joy":
        // Triple happy "キュ・キュ・キュルル〜〜♪"
        this.playSyllable({
          startDelay: 0,
          duration: 0.15,
          startFreq: 900 * pitch,
          peakFreq: 1360 * pitch,
          endFreq: 1120 * pitch,
          waveform,
          vibratoDepth: vibDepth,
          vibratoRate: vibRate
        });
        this.playSyllable({
          startDelay: 0.18,
          duration: 0.15,
          startFreq: 970 * pitch,
          peakFreq: 1450 * pitch,
          endFreq: 1200 * pitch,
          waveform,
          vibratoDepth: vibDepth,
          vibratoRate: vibRate
        });
        this.playSyllable({
          startDelay: 0.36,
          duration: 0.40,
          startFreq: 1040 * pitch,
          peakFreq: 1580 * pitch,
          endFreq: 1280 * pitch,
          waveform,
          vibratoDepth: vibDepth * 1.8,
          vibratoRate: vibRate * 1.25,
          shimmer: true
        });
        break;

      case "purr":
        // Soft trill "キュルル…♪"
        this.playSyllable({
          startDelay: 0,
          duration: 0.34,
          startFreq: 760 * pitch,
          peakFreq: 1080 * pitch,
          endFreq: 880 * pitch,
          waveform,
          vibratoDepth: 34,
          vibratoRate: 19
        });
        break;

      case "surprised":
        // Quick cute "キュッ！？"
        this.playSyllable({
          startDelay: 0,
          duration: 0.13,
          startFreq: 940 * pitch,
          peakFreq: 1620 * pitch,
          endFreq: 1420 * pitch,
          waveform,
          vibratoDepth: 8,
          vibratoRate: 14
        });
        break;

      case "hungry":
        // Plaintive descending "キュウぅ〜…"
        this.playSyllable({
          startDelay: 0,
          duration: 0.46,
          startFreq: 900 * pitch,
          peakFreq: 1010 * pitch,
          endFreq: 560 * pitch,
          waveform,
          vibratoDepth: 22,
          vibratoRate: 9
        });
        break;

      case "delinquent_cool":
        // Tough low "キュァ〜！"
        this.playSyllable({
          startDelay: 0,
          duration: 0.28,
          startFreq: 560 * pitch,
          peakFreq: 860 * pitch,
          endFreq: 640 * pitch,
          waveform: "triangle",
          vibratoDepth: 16,
          vibratoRate: 9
        });
        break;

      case "delinquent_dere":
        // Starts tough low then melts into sweet high "キュ…キュ〜〜♡"
        this.playSyllable({
          startDelay: 0,
          duration: 0.17,
          startFreq: 590 * pitch,
          peakFreq: 820 * pitch,
          endFreq: 720 * pitch,
          waveform: "triangle",
          vibratoDepth: 12,
          vibratoRate: 10
        });
        this.playSyllable({
          startDelay: 0.21,
          duration: 0.35,
          startFreq: 880 * pitch,
          peakFreq: 1390 * pitch,
          endFreq: 1160 * pitch,
          waveform: "sine",
          vibratoDepth: 24,
          vibratoRate: 14,
          shimmer: true
        });
        break;

      case "angel_joy":
        this.playSyllable({
          startDelay: 0,
          duration: 0.20,
          startFreq: 1020 * pitch,
          peakFreq: 1550 * pitch,
          endFreq: 1300 * pitch,
          waveform: "sine",
          vibratoDepth: 24,
          vibratoRate: 15,
          shimmer: true
        });
        this.playSyllable({
          startDelay: 0.24,
          duration: 0.36,
          startFreq: 1160 * pitch,
          peakFreq: 1740 * pitch,
          endFreq: 1460 * pitch,
          waveform: "sine",
          vibratoDepth: 28,
          vibratoRate: 16,
          shimmer: true
        });
        break;

      case "eating":
        // Cute munching "もぐ・もぐ・キューー♪"
        this.playSyllable({
          startDelay: 0,
          duration: 0.11,
          startFreq: 520,
          peakFreq: 690,
          endFreq: 480,
          volume: 0.15,
          waveform: "triangle",
          vibratoDepth: 5,
          vibratoRate: 8,
          breathAttack: false
        });
        this.playSyllable({
          startDelay: 0.17,
          duration: 0.11,
          startFreq: 550,
          peakFreq: 740,
          endFreq: 500,
          volume: 0.15,
          waveform: "triangle",
          vibratoDepth: 5,
          vibratoRate: 8,
          breathAttack: false
        });
        this.playSyllable({
          startDelay: 0.36,
          duration: 0.34,
          startFreq: 880 * pitch,
          peakFreq: 1420 * pitch,
          endFreq: 1180 * pitch,
          waveform,
          vibratoDepth: vibDepth,
          vibratoRate: vibRate,
          shimmer: true
        });
        break;

      case "idle_qq":
        // Gentle double "キュー、キュー"
        this.playSyllable({
          startDelay: 0,
          duration: 0.19,
          startFreq: 810 * pitch,
          peakFreq: 1190 * pitch,
          endFreq: 920 * pitch,
          volume: 0.14,
          waveform,
          vibratoDepth: vibDepth,
          vibratoRate: vibRate
        });
        this.playSyllable({
          startDelay: 0.24,
          duration: 0.21,
          startFreq: 850 * pitch,
          peakFreq: 1250 * pitch,
          endFreq: 960 * pitch,
          volume: 0.15,
          waveform,
          vibratoDepth: vibDepth,
          vibratoRate: vibRate
        });
        break;

      case "cute_short":
      default:
        this.playSyllable({
          startDelay: 0,
          duration: 0.23,
          startFreq: 850 * pitch,
          peakFreq: 1330 * pitch,
          endFreq: 990 * pitch,
          waveform,
          vibratoDepth: vibDepth,
          vibratoRate: vibRate,
          shimmer: isAngel
        });
        break;
    }

    // Subtle haptics on Android / Pixel 10 if supported
    if (typeof navigator !== "undefined" && navigator.vibrate) {
      try {
        navigator.vibrate(cryType === "belly_joy" ? [16, 36, 22] : 12);
      } catch (_) {}
    }
  }
}
