// Web Audio API vocal-tract formant synthesizer for Gomachan's "Q-Q" (キューキュー) cries.
// Uses a soft child-like glottal PeriodicWave, palatal /kʲ/ consonant burst, and 3 parallel
// vocal-tract formant filters (F1/F2/F3) gliding /j/ -> /u/ ("キ→ュ→ウ") so it sounds like
// an adorable baby seal voice rather than a sine-wave beep.

import { EVOLUTION_FORMS, VOICE_VARIANTS } from "./config.js";

/**
 * Generates Fourier coefficients for a warm, plush child-like glottal pulse.
 * Steep spectral roll-off (~ -10 to -12 dB/oct) gives rich harmonics for vocal formants
 * without the harsh buzzing of a raw sawtooth oscillator.
 */
export function buildGlottalWaveCoeffs(harmonics = 20, softness = 1.48) {
  const real = new Float32Array(harmonics + 1);
  const imag = new Float32Array(harmonics + 1);
  real[0] = 0;
  imag[0] = 0;
  for (let n = 1; n <= harmonics; n++) {
    // Gentle low-order emphasis + smooth upper roll-off (Rosenberg-like glottal spectrum)
    const rolloff = 1 / Math.pow(n, softness);
    const highCut = n > 10 ? Math.exp(-(n - 10) * 0.16) : 1.0;
    imag[n] = rolloff * highCut;
  }
  return { real, imag };
}

export class GomachanSoundEngine {
  constructor() {
    this.ctx = null;
    this.masterOut = null;
    this.glottalWave = null;
    this.softWave = null;
    this.noiseBuffer = null;
    this.muted = false;
  }

  ensureContext() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        const now = this.ctx.currentTime;

        // Build warm child-voice glottal waves
        const mainCoeffs = buildGlottalWaveCoeffs(20, 1.45);
        this.glottalWave = this.ctx.createPeriodicWave(mainCoeffs.real, mainCoeffs.imag, {
          disableNormalization: false
        });
        const softCoeffs = buildGlottalWaveCoeffs(16, 1.75);
        this.softWave = this.ctx.createPeriodicWave(softCoeffs.real, softCoeffs.imag, {
          disableNormalization: false
        });

        // Master bus: gentle high-shelf softening + tiny warm room echo + dynamics protection
        const compressor = this.ctx.createDynamicsCompressor();
        compressor.threshold.setValueAtTime(-14, now);
        compressor.knee.setValueAtTime(16, now);
        compressor.ratio.setValueAtTime(5, now);
        compressor.attack.setValueAtTime(0.004, now);
        compressor.release.setValueAtTime(0.11, now);

        const presenceShelf = this.ctx.createBiquadFilter();
        presenceShelf.type = "highshelf";
        presenceShelf.frequency.setValueAtTime(4400, now);
        presenceShelf.gain.setValueAtTime(-5.5, now);

        const hpClean = this.ctx.createBiquadFilter();
        hpClean.type = "highpass";
        hpClean.frequency.setValueAtTime(160, now);
        hpClean.Q.setValueAtTime(0.7, now);

        // Subtle short room reflection (15ms) so voice sounds cute & alive, not dry synth
        const dryGain = this.ctx.createGain();
        dryGain.gain.setValueAtTime(0.95, now);

        const echoDelay = this.ctx.createDelay(0.1);
        echoDelay.delayTime.setValueAtTime(0.016, now);
        const echoFilter = this.ctx.createBiquadFilter();
        echoFilter.type = "lowpass";
        echoFilter.frequency.setValueAtTime(2800, now);
        const echoGain = this.ctx.createGain();
        echoGain.gain.setValueAtTime(0.14, now);

        hpClean.connect(presenceShelf);
        presenceShelf.connect(dryGain);
        dryGain.connect(compressor);

        presenceShelf.connect(echoDelay);
        echoDelay.connect(echoFilter);
        echoFilter.connect(echoGain);
        echoGain.connect(compressor);

        compressor.connect(this.ctx.destination);
        this.masterOut = hpClean;

        // Pre-bake 0.5s soft noise buffer (reused for consonant burst & vocal breathiness)
        const len = Math.floor(this.ctx.sampleRate * 0.5);
        const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = buf.getChannelData(0);
        let prev = 0;
        for (let i = 0; i < len; i++) {
          const white = Math.random() * 2 - 1;
          // Mildly softened noise (less harsh than raw white noise)
          prev = prev * 0.35 + white * 0.65;
          data[i] = prev;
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
   * Plays a single adorable vocal syllable ("キュー！", "キュッ", "キュァ", etc.)
   * using consonant burst + 3 parallel vocal-tract formants gliding /j/ -> vowel.
   */
  playKyuSyllable({
    startDelay = 0,
    duration = 0.22,
    startFreq = 540,
    peakFreq = 740,
    endFreq = 650,
    volume = 0.42,
    vowel = "u",            // "u" (キュー) | "a" (キュァ) | "o" (キュォ)
    consonant = true,       // soft palatal /kʲ/ onset
    breathiness = 0.08,     // airy baby-voice breath layer
    vibratoDepth = 9,
    vibratoRate = 6.2,
    trill = false,          // soft "キュルル" flutter
    softVoice = false,
    shimmer = false,
    formantScale = 1.0      // >1 smaller/cuter vocal tract, <1 deeper
  }) {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterOut || !this.glottalWave) return;

    // Tiny natural organic variation so repeated touches feel alive
    const jitterPitch = 1 + (Math.random() - 0.5) * 0.05;
    const jitterDur = 1 + (Math.random() - 0.5) * 0.06;
    const dur = Math.max(0.08, duration * jitterDur);
    const fStart = Math.max(140, startFreq * jitterPitch);
    const fPeak = Math.max(150, peakFreq * jitterPitch);
    const fEnd = Math.max(130, endFreq * jitterPitch);

    const t0 = ctx.currentTime + startDelay;
    const vot = consonant ? Math.min(0.018, dur * 0.14) : 0; // Voice Onset Time for crisp soft "k-"
    const tV = t0 + vot;
    const voicedDur = Math.max(0.06, dur - vot);
    const tRise = tV + voicedDur * 0.34;
    const tHold = tV + voicedDur * 0.64;
    const tEnd = tV + voicedDur;

    // 1. Soft palatal /kʲ/ consonant burst ("キッ" の可愛らしい立ち上がり)
    if (consonant && this.noiseBuffer) {
      const burst = ctx.createBufferSource();
      burst.buffer = this.noiseBuffer;

      const burstFilter = ctx.createBiquadFilter();
      burstFilter.type = "bandpass";
      burstFilter.frequency.setValueAtTime(3250 * formantScale, t0);
      burstFilter.frequency.exponentialRampToValueAtTime(2550 * formantScale, t0 + 0.026);
      burstFilter.Q.setValueAtTime(2.8, t0);

      const burstGain = ctx.createGain();
      burstGain.gain.setValueAtTime(0.0008, t0);
      burstGain.gain.linearRampToValueAtTime(volume * 0.28, t0 + 0.005);
      burstGain.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.028);

      burst.connect(burstFilter);
      burstFilter.connect(burstGain);
      burstGain.connect(this.masterOut);
      burst.start(t0, Math.random() * 0.25, 0.035);
    }

    // 2. Glottal vocal cord source (PeriodicWave)
    const osc = ctx.createOscillator();
    osc.setPeriodicWave(softVoice ? this.softWave : this.glottalWave);
    osc.frequency.setValueAtTime(fStart, tV);
    osc.frequency.exponentialRampToValueAtTime(fPeak, tRise);
    osc.frequency.exponentialRampToValueAtTime(fPeak * 0.96, tHold);
    osc.frequency.exponentialRampToValueAtTime(fEnd, tEnd);

    // Subtle second detuned vocal-cord harmonic shimmer (+0.3% unison warmth)
    const oscWarm = ctx.createOscillator();
    oscWarm.type = "sine";
    oscWarm.frequency.setValueAtTime(fStart, tV);
    oscWarm.frequency.exponentialRampToValueAtTime(fPeak, tRise);
    oscWarm.frequency.exponentialRampToValueAtTime(fPeak * 0.96, tHold);
    oscWarm.frequency.exponentialRampToValueAtTime(fEnd, tEnd);

    // 3. Natural expressive vibrato (fades in smoothly after attack)
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.setValueAtTime(vibratoRate, tV);
    lfoGain.gain.setValueAtTime(vibratoDepth * 0.15, tV);
    lfoGain.gain.linearRampToValueAtTime(vibratoDepth, tHold);
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);
    lfoGain.connect(oscWarm.frequency);

    // 4. Parallel 3-Formant Vocal Tract Filters (gliding /j/ -> target vowel)
    // Child / baby-seal vocal tract formant frequencies (scaled ~1.25x adult)
    const startFormants = { f1: 370 * formantScale, f2: 3050 * formantScale, f3: 3850 * formantScale };
    let targetFormants;
    if (vowel === "a") {
      // "キュァ！" (cheeky delinquent)
      targetFormants = { f1: 820 * formantScale, f2: 1520 * formantScale, f3: 3050 * formantScale };
    } else if (vowel === "o") {
      // "キュォ〜" (soft round)
      targetFormants = { f1: 560 * formantScale, f2: 1220 * formantScale, f3: 2950 * formantScale };
    } else {
      // "キュー！" (classic cute Japanese /kʲuː/)
      targetFormants = { f1: 450 * formantScale, f2: 1580 * formantScale, f3: 3020 * formantScale };
    }

    const glideEnd = Math.min(tEnd, tV + Math.min(0.072, voicedDur * 0.42));

    const makeFormant = (fStartHz, fEndHz, qVal, gainVal) => {
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(Math.min(7200, Math.max(180, fStartHz)), tV);
      bp.frequency.exponentialRampToValueAtTime(Math.min(7200, Math.max(180, fEndHz)), glideEnd);
      bp.Q.setValueAtTime(qVal, tV);

      const g = ctx.createGain();
      g.gain.setValueAtTime(gainVal, tV);
      bp.connect(g);
      return { bp, g };
    };

    const form1 = makeFormant(startFormants.f1, targetFormants.f1, 3.6, 1.25);
    const form2 = makeFormant(startFormants.f2, targetFormants.f2, 4.8, 0.92);
    const form3 = makeFormant(startFormants.f3, targetFormants.f3, 5.8, 0.30);

    // Warm direct fundamental blend so phone speakers sound round and never telephone-thin
    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(0.32, tV);

    // 5. Amplitude envelope (plus optional soft "キュルル" tongue trill modulation)
    const env = ctx.createGain();
    const attackDur = Math.min(0.022, voicedDur * 0.16);
    env.gain.setValueAtTime(0.0008, tV);
    env.gain.linearRampToValueAtTime(volume, tV + attackDur);
    env.gain.linearRampToValueAtTime(volume * 0.88, tHold);
    env.gain.exponentialRampToValueAtTime(0.0008, tEnd);

    // Optional soft trill ("キュルル〜♪") gentle amplitude flutter in the middle section
    let trillOsc = null;
    let trillDepthGain = null;
    let outNode = env;
    if (trill && voicedDur > 0.18) {
      const trillGate = ctx.createGain();
      trillGate.gain.setValueAtTime(1.0, tV);
      trillOsc = ctx.createOscillator();
      trillOsc.type = "sine";
      trillOsc.frequency.setValueAtTime(21, tV);
      trillDepthGain = ctx.createGain();
      trillDepthGain.gain.setValueAtTime(0.0, tV);
      trillDepthGain.gain.linearRampToValueAtTime(0.24, tV + 0.08);
      trillDepthGain.gain.linearRampToValueAtTime(0.20, tHold);
      trillDepthGain.gain.linearRampToValueAtTime(0.0, tEnd);
      trillOsc.connect(trillDepthGain);
      trillDepthGain.connect(trillGate.gain);
      env.connect(trillGate);
      outNode = trillGate;
    }

    // Connect glottal voice through parallel formants
    osc.connect(form1.bp);
    osc.connect(form2.bp);
    osc.connect(form3.bp);
    form1.g.connect(env);
    form2.g.connect(env);
    form3.g.connect(env);

    oscWarm.connect(bodyGain);
    bodyGain.connect(env);

    // 6. Soft breathy vocal aspiration passed through F2 & F3 (organic baby voice airiness)
    let breathSrc = null;
    if (breathiness > 0 && this.noiseBuffer) {
      breathSrc = ctx.createBufferSource();
      breathSrc.buffer = this.noiseBuffer;
      breathSrc.loop = true;
      const bGain = ctx.createGain();
      bGain.gain.setValueAtTime(breathiness, tV);
      breathSrc.connect(bGain);
      bGain.connect(form2.bp);
      bGain.connect(form3.bp);
    }

    outNode.connect(this.masterOut);

    osc.start(tV);
    oscWarm.start(tV);
    lfo.start(tV);
    if (trillOsc) trillOsc.start(tV);
    if (breathSrc) breathSrc.start(tV, Math.random() * 0.2);

    const stopAt = tEnd + 0.03;
    osc.stop(stopAt);
    oscWarm.stop(stopAt);
    lfo.stop(stopAt);
    if (trillOsc) trillOsc.stop(stopAt);
    if (breathSrc) breathSrc.stop(stopAt);

    // 7. Delicate fairy/angel chime sparkle (very subtle, cute)
    if (shimmer) {
      const bell = ctx.createOscillator();
      const bellGain = ctx.createGain();
      bell.type = "sine";
      bell.frequency.setValueAtTime(fPeak * 2.0, tV + 0.03);
      bellGain.gain.setValueAtTime(0.0008, tV + 0.03);
      bellGain.gain.linearRampToValueAtTime(volume * 0.10, tV + 0.07);
      bellGain.gain.exponentialRampToValueAtTime(0.0008, tEnd + 0.14);
      bell.connect(bellGain);
      bellGain.connect(this.masterOut);
      bell.start(tV + 0.03);
      bell.stop(tEnd + 0.16);
    }
  }

  /**
   * Plays a soft cute munching pop ("もぐ") for eating animation.
   */
  playMunch(startDelay = 0, pitch = 1.0) {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterOut) return;
    const t0 = ctx.currentTime + startDelay;

    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(240 * pitch, t0);
    osc.frequency.exponentialRampToValueAtTime(380 * pitch, t0 + 0.035);
    osc.frequency.exponentialRampToValueAtTime(190 * pitch, t0 + 0.09);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.001, t0);
    env.gain.linearRampToValueAtTime(0.18, t0 + 0.018);
    env.gain.exponentialRampToValueAtTime(0.001, t0 + 0.095);

    osc.connect(env);
    env.connect(this.masterOut);
    osc.start(t0);
    osc.stop(t0 + 0.11);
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
    const formantScale = Math.max(0.84, Math.min(1.18, 0.92 + (pitch - 1) * 0.45));
    const vibDepth = voiceCfg.vibratoDepth;
    const vibRate = voiceCfg.vibratoRate;
    const isSoft = state.voiceVariant === "husky";
    const isAngel = state.form === "angel" || state.accessory === "santa";

    switch (cryType) {
      case "happy_long":
        // Classic adorable double "キュー！キュ〜〜♪"
        this.playKyuSyllable({
          startDelay: 0,
          duration: 0.17,
          startFreq: 530 * pitch,
          peakFreq: 730 * pitch,
          endFreq: 640 * pitch,
          volume: 0.42,
          vibratoDepth: vibDepth * 0.7,
          vibratoRate: vibRate,
          softVoice: isSoft,
          formantScale,
          shimmer: isAngel
        });
        this.playKyuSyllable({
          startDelay: 0.21,
          duration: 0.28,
          startFreq: 575 * pitch,
          peakFreq: 800 * pitch,
          endFreq: 705 * pitch,
          volume: 0.45,
          vibratoDepth: vibDepth * 1.15,
          vibratoRate: vibRate,
          softVoice: isSoft,
          formantScale,
          shimmer: isAngel
        });
        break;

      case "belly_joy":
        // Joyful bouncy "キュ・キュ・キュ〜〜♪"
        this.playKyuSyllable({
          startDelay: 0,
          duration: 0.13,
          startFreq: 560 * pitch,
          peakFreq: 750 * pitch,
          endFreq: 660 * pitch,
          volume: 0.40,
          vibratoDepth: vibDepth * 0.6,
          vibratoRate: vibRate,
          softVoice: isSoft,
          formantScale
        });
        this.playKyuSyllable({
          startDelay: 0.155,
          duration: 0.13,
          startFreq: 600 * pitch,
          peakFreq: 810 * pitch,
          endFreq: 720 * pitch,
          volume: 0.42,
          vibratoDepth: vibDepth * 0.6,
          vibratoRate: vibRate,
          softVoice: isSoft,
          formantScale
        });
        this.playKyuSyllable({
          startDelay: 0.31,
          duration: 0.34,
          startFreq: 620 * pitch,
          peakFreq: 850 * pitch,
          endFreq: 760 * pitch,
          volume: 0.46,
          vibratoDepth: vibDepth * 1.35,
          vibratoRate: vibRate * 1.05,
          trill: true,
          softVoice: isSoft,
          formantScale,
          shimmer: true
        });
        break;

      case "purr":
        // Cozy content "キュルル〜♪"
        this.playKyuSyllable({
          startDelay: 0,
          duration: 0.32,
          startFreq: 495 * pitch,
          peakFreq: 650 * pitch,
          endFreq: 560 * pitch,
          volume: 0.38,
          vibratoDepth: vibDepth,
          vibratoRate: vibRate,
          trill: true,
          breathiness: 0.11,
          softVoice: true,
          formantScale
        });
        break;

      case "surprised":
        // Cute startled "キュッ！？"
        this.playKyuSyllable({
          startDelay: 0,
          duration: 0.115,
          startFreq: 590 * pitch,
          peakFreq: 890 * pitch,
          endFreq: 830 * pitch,
          volume: 0.44,
          vibratoDepth: 4,
          vibratoRate: vibRate,
          softVoice: isSoft,
          formantScale: formantScale * 1.04
        });
        break;

      case "hungry":
        // Sweet pitiful drooping "キュウぅ〜…"
        this.playKyuSyllable({
          startDelay: 0,
          duration: 0.42,
          startFreq: 590 * pitch,
          peakFreq: 645 * pitch,
          endFreq: 430 * pitch,
          volume: 0.36,
          vowel: "u",
          breathiness: 0.14,
          vibratoDepth: 11,
          vibratoRate: 5.2,
          softVoice: true,
          formantScale: formantScale * 0.96
        });
        break;

      case "delinquent_cool":
        // Cheeky tough-cute "キュァ〜！"
        this.playKyuSyllable({
          startDelay: 0,
          duration: 0.25,
          startFreq: 420 * pitch,
          peakFreq: 575 * pitch,
          endFreq: 455 * pitch,
          volume: 0.44,
          vowel: "a",
          breathiness: 0.10,
          vibratoDepth: 8,
          vibratoRate: 5.5,
          formantScale: formantScale * 0.90
        });
        break;

      case "delinquent_dere":
        // Starts cheeky "キュッ…" then melts into super sweet "キュ〜〜♡"
        this.playKyuSyllable({
          startDelay: 0,
          duration: 0.15,
          startFreq: 440 * pitch,
          peakFreq: 560 * pitch,
          endFreq: 500 * pitch,
          volume: 0.38,
          vowel: "a",
          vibratoDepth: 6,
          vibratoRate: 5.5,
          formantScale: formantScale * 0.92
        });
        this.playKyuSyllable({
          startDelay: 0.19,
          duration: 0.30,
          startFreq: 570 * pitch,
          peakFreq: 790 * pitch,
          endFreq: 700 * pitch,
          volume: 0.44,
          vowel: "u",
          vibratoDepth: 12,
          vibratoRate: 6.4,
          formantScale: formantScale * 1.03,
          shimmer: true
        });
        break;

      case "angel_joy":
        // Sparkling cute "キュン♪ キュ〜〜♡"
        this.playKyuSyllable({
          startDelay: 0,
          duration: 0.17,
          startFreq: 600 * pitch,
          peakFreq: 820 * pitch,
          endFreq: 730 * pitch,
          volume: 0.42,
          vibratoDepth: 11,
          vibratoRate: 6.6,
          formantScale: formantScale * 1.05,
          shimmer: true
        });
        this.playKyuSyllable({
          startDelay: 0.21,
          duration: 0.31,
          startFreq: 650 * pitch,
          peakFreq: 880 * pitch,
          endFreq: 780 * pitch,
          volume: 0.45,
          vibratoDepth: 14,
          vibratoRate: 6.8,
          formantScale: formantScale * 1.06,
          shimmer: true
        });
        break;

      case "eating":
        // Soft "もぐ・もぐ" + happy "キューー♪"
        this.playMunch(0, 1.0);
        this.playMunch(0.15, 1.08);
        this.playKyuSyllable({
          startDelay: 0.34,
          duration: 0.28,
          startFreq: 560 * pitch,
          peakFreq: 790 * pitch,
          endFreq: 690 * pitch,
          volume: 0.44,
          vibratoDepth: vibDepth,
          vibratoRate: vibRate,
          softVoice: isSoft,
          formantScale,
          shimmer: true
        });
        break;

      case "idle_qq":
        // Gentle sweet "キュー、キュー"
        this.playKyuSyllable({
          startDelay: 0,
          duration: 0.16,
          startFreq: 525 * pitch,
          peakFreq: 695 * pitch,
          endFreq: 610 * pitch,
          volume: 0.28,
          vibratoDepth: vibDepth * 0.7,
          vibratoRate: vibRate,
          softVoice: true,
          formantScale
        });
        this.playKyuSyllable({
          startDelay: 0.21,
          duration: 0.18,
          startFreq: 550 * pitch,
          peakFreq: 735 * pitch,
          endFreq: 640 * pitch,
          volume: 0.30,
          vibratoDepth: vibDepth * 0.8,
          vibratoRate: vibRate,
          softVoice: true,
          formantScale
        });
        break;

      case "cute_short":
      default:
        // Adorable perky single "キュー♪"
        this.playKyuSyllable({
          startDelay: 0,
          duration: 0.20,
          startFreq: 545 * pitch,
          peakFreq: 750 * pitch,
          endFreq: 660 * pitch,
          volume: 0.43,
          vibratoDepth: vibDepth,
          vibratoRate: vibRate,
          softVoice: isSoft,
          formantScale,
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
