// Web Audio API synthesizer for Gomachan's "Q-Q" (キューキュー) cries & sound effects.
// Generates dynamic baby seal vocalizations with pitch envelopes, formant filtering, and vibrato.

import { EVOLUTION_FORMS, VOICE_VARIANTS } from "./config.js";

export class GomachanSoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensureContext() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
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
   * Plays a single "Q" (キュー) vocal syllable with formant resonance.
   */
  playSyllable({
    startDelay = 0,
    duration = 0.26,
    startFreq = 880,
    peakFreq = 1320,
    endFreq = 980,
    volume = 0.22,
    waveform = "sine",
    vibratoDepth = 18,
    vibratoRate = 12,
    shimmer = false
  }) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const t0 = ctx.currentTime + startDelay;
    const tPeak = t0 + duration * 0.35;
    const tEnd = t0 + duration;

    // Main vocal cord oscillator
    const osc = ctx.createOscillator();
    osc.type = waveform;
    osc.frequency.setValueAtTime(startFreq, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(80, peakFreq), tPeak);
    osc.frequency.exponentialRampToValueAtTime(Math.max(80, endFreq), tEnd);

    // Subtle second harmonic for seal pup timbre ("kyu")
    const subOsc = ctx.createOscillator();
    subOsc.type = "triangle";
    subOsc.frequency.setValueAtTime(startFreq * 1.5, t0);
    subOsc.frequency.exponentialRampToValueAtTime(Math.max(120, peakFreq * 1.5), tPeak);
    subOsc.frequency.exponentialRampToValueAtTime(Math.max(120, endFreq * 1.5), tEnd);

    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.18, t0);

    // Vibrato LFO
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.setValueAtTime(vibratoRate, t0);
    lfoGain.gain.setValueAtTime(vibratoDepth, t0);
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    // Formant filter (makes it sound vocal like "Kyu" rather than a plain beep)
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(startFreq * 1.2, t0);
    filter.frequency.exponentialRampToValueAtTime(peakFreq * 1.35, tPeak);
    filter.Q.setValueAtTime(1.6, t0);

    // Amplitude envelope
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.001, t0);
    env.gain.linearRampToValueAtTime(volume, t0 + Math.min(0.04, duration * 0.2));
    env.gain.setValueAtTime(volume * 0.9, t0 + duration * 0.65);
    env.gain.exponentialRampToValueAtTime(0.001, tEnd);

    osc.connect(filter);
    subOsc.connect(subGain);
    subGain.connect(filter);
    filter.connect(env);
    env.connect(ctx.destination);

    osc.start(t0);
    subOsc.start(t0);
    lfo.start(t0);

    osc.stop(tEnd + 0.02);
    subOsc.stop(tEnd + 0.02);
    lfo.stop(tEnd + 0.02);

    // Angel shimmer bell overtone if enabled
    if (shimmer) {
      const bell = ctx.createOscillator();
      const bellGain = ctx.createGain();
      bell.type = "sine";
      bell.frequency.setValueAtTime(peakFreq * 2.0, t0);
      bellGain.gain.setValueAtTime(0.001, t0);
      bellGain.gain.linearRampToValueAtTime(volume * 0.25, t0 + 0.03);
      bellGain.gain.exponentialRampToValueAtTime(0.001, tEnd + 0.12);
      bell.connect(bellGain);
      bellGain.connect(ctx.destination);
      bell.start(t0);
      bell.stop(tEnd + 0.14);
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
        // "キューー、キュ〜〜♪"
        this.playSyllable({
          startDelay: 0,
          duration: 0.24,
          startFreq: 860 * pitch,
          peakFreq: 1320 * pitch,
          endFreq: 1120 * pitch,
          waveform,
          vibratoDepth: vibDepth,
          vibratoRate: vibRate,
          shimmer: isAngel
        });
        this.playSyllable({
          startDelay: 0.27,
          duration: 0.38,
          startFreq: 940 * pitch,
          peakFreq: 1480 * pitch,
          endFreq: 1180 * pitch,
          waveform,
          vibratoDepth: vibDepth * 1.4,
          vibratoRate: vibRate,
          shimmer: isAngel
        });
        break;

      case "belly_joy":
        // Triple happy "キュ・キュ・キュルル〜〜♪"
        this.playSyllable({
          startDelay: 0,
          duration: 0.16,
          startFreq: 920 * pitch,
          peakFreq: 1350 * pitch,
          endFreq: 1100 * pitch,
          waveform,
          vibratoDepth: vibDepth,
          vibratoRate: vibRate
        });
        this.playSyllable({
          startDelay: 0.19,
          duration: 0.16,
          startFreq: 980 * pitch,
          peakFreq: 1440 * pitch,
          endFreq: 1180 * pitch,
          waveform,
          vibratoDepth: vibDepth,
          vibratoRate: vibRate
        });
        this.playSyllable({
          startDelay: 0.38,
          duration: 0.42,
          startFreq: 1050 * pitch,
          peakFreq: 1560 * pitch,
          endFreq: 1280 * pitch,
          waveform,
          vibratoDepth: vibDepth * 1.8,
          vibratoRate: vibRate * 1.3,
          shimmer: true
        });
        break;

      case "purr":
        // Soft trill "キュルル…"
        this.playSyllable({
          startDelay: 0,
          duration: 0.36,
          startFreq: 780 * pitch,
          peakFreq: 1080 * pitch,
          endFreq: 890 * pitch,
          waveform,
          vibratoDepth: 35,
          vibratoRate: 20
        });
        break;

      case "surprised":
        // Quick high "キュッ！？"
        this.playSyllable({
          startDelay: 0,
          duration: 0.14,
          startFreq: 950 * pitch,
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
          duration: 0.48,
          startFreq: 920 * pitch,
          peakFreq: 1020 * pitch,
          endFreq: 560 * pitch,
          waveform,
          vibratoDepth: 22,
          vibratoRate: 9
        });
        break;

      case "delinquent_cool":
        // Tough low "キュァ〜？"
        this.playSyllable({
          startDelay: 0,
          duration: 0.30,
          startFreq: 560 * pitch,
          peakFreq: 860 * pitch,
          endFreq: 640 * pitch,
          waveform: "triangle",
          vibratoDepth: 16,
          vibratoRate: 9
        });
        break;

      case "delinquent_dere":
        // Starts low then turns sweet high "キュ…キュ〜〜♡"
        this.playSyllable({
          startDelay: 0,
          duration: 0.18,
          startFreq: 600 * pitch,
          peakFreq: 820 * pitch,
          endFreq: 720 * pitch,
          waveform: "triangle",
          vibratoDepth: 12,
          vibratoRate: 10
        });
        this.playSyllable({
          startDelay: 0.22,
          duration: 0.36,
          startFreq: 880 * pitch,
          peakFreq: 1380 * pitch,
          endFreq: 1150 * pitch,
          waveform: "sine",
          vibratoDepth: 25,
          vibratoRate: 14,
          shimmer: true
        });
        break;

      case "angel_joy":
        this.playSyllable({
          startDelay: 0,
          duration: 0.22,
          startFreq: 1040 * pitch,
          peakFreq: 1560 * pitch,
          endFreq: 1320 * pitch,
          waveform: "sine",
          vibratoDepth: 24,
          vibratoRate: 15,
          shimmer: true
        });
        this.playSyllable({
          startDelay: 0.25,
          duration: 0.38,
          startFreq: 1180 * pitch,
          peakFreq: 1760 * pitch,
          endFreq: 1480 * pitch,
          waveform: "sine",
          vibratoDepth: 30,
          vibratoRate: 16,
          shimmer: true
        });
        break;

      case "eating":
        // Munching "もぐ・もぐ・キューー♪"
        this.playSyllable({
          startDelay: 0,
          duration: 0.12,
          startFreq: 520,
          peakFreq: 680,
          endFreq: 480,
          volume: 0.16,
          waveform: "triangle",
          vibratoDepth: 5,
          vibratoRate: 8
        });
        this.playSyllable({
          startDelay: 0.18,
          duration: 0.12,
          startFreq: 540,
          peakFreq: 720,
          endFreq: 500,
          volume: 0.16,
          waveform: "triangle",
          vibratoDepth: 5,
          vibratoRate: 8
        });
        this.playSyllable({
          startDelay: 0.38,
          duration: 0.35,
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
          duration: 0.20,
          startFreq: 820 * pitch,
          peakFreq: 1180 * pitch,
          endFreq: 920 * pitch,
          volume: 0.14,
          waveform,
          vibratoDepth: vibDepth,
          vibratoRate: vibRate
        });
        this.playSyllable({
          startDelay: 0.25,
          duration: 0.22,
          startFreq: 850 * pitch,
          peakFreq: 1240 * pitch,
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
          duration: 0.25,
          startFreq: 860 * pitch,
          peakFreq: 1320 * pitch,
          endFreq: 980 * pitch,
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
        navigator.vibrate(cryType === "belly_joy" ? [18, 40, 25] : 15);
      } catch (_) {}
    }
  }
}
