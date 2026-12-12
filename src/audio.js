/**
 * Step 8 ambient sound engine — 100% generated Web Audio, no audio files.
 *
 * A noir room tone built from oscillators + filtered noise:
 *  - low drone (55 Hz sine + detuned 110 Hz triangle + 82.4 Hz fifth)
 *  - brown-noise "rain / room" through a slowly breathing lowpass filter
 *  - a soft clock tick every 2 s (the eleven seconds, remembered)
 *  - story progress (setMood) opens the filter and raises a dissonant
 *    minor-second shimmer in the ZERO chapter — sound follows narrative.
 *
 * Rules honoured: AudioContext is created/resumed ONLY inside a user
 * gesture (the sound gate / toggle), never autoplayed; master gain fades
 * in/out so toggling never clicks; everything is stoppable and the
 * context is suspended when muted to save battery.
 */

class AmbientEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.filter = null;
    this.shimmerGain = null;
    this.tickTimer = null;
    this.playing = false;
    this.mood = 0;
  }

  /** Build the graph. Must be called from a user gesture. */
  ensureContext() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;

    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(ctx.destination);

    // Drone stack.
    const droneGain = ctx.createGain();
    droneGain.gain.value = 0.05;
    droneGain.connect(this.master);
    [
      { type: 'sine', freq: 55, gain: 1 },
      { type: 'triangle', freq: 110.3, gain: 0.35 },
      { type: 'sine', freq: 82.41, gain: 0.5 },
    ].forEach(({ type, freq, gain }) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.value = gain;
      osc.connect(g).connect(droneGain);
      osc.start();
    });

    // Dissonant shimmer for the finale (minor second above the fifth),
    // silent until setMood pushes it up in the ZERO chapter.
    const shimmer = ctx.createOscillator();
    shimmer.type = 'sine';
    shimmer.frequency.value = 87.31; // F2 against E2 fifth
    this.shimmerGain = ctx.createGain();
    this.shimmerGain.gain.value = 0;
    shimmer.connect(this.shimmerGain).connect(this.master);
    shimmer.start();

    // Brown noise -> lowpass = rain against a window / room tone.
    const len = ctx.sampleRate * 4;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.2;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 380;
    this.filter.Q.value = 0.4;
    const noiseGain = ctx.createGain();
    noiseGain.gain.value = 0.16;
    noise.connect(this.filter).connect(noiseGain).connect(this.master);
    noise.start();

    // Slow LFO so the room "breathes" instead of sitting static.
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 90;
    lfo.connect(lfoGain).connect(this.filter.frequency);
    lfo.start();
  }

  /** One soft clock tick — short filtered click, very quiet. */
  tick() {
    if (!this.ctx || !this.playing) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = 1900;
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(0.012, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1900;
    bp.Q.value = 6;
    osc.connect(bp).connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.06);
  }

  async start() {
    this.ensureContext();
    if (!this.ctx) return false;
    await this.ctx.resume();
    this.playing = true;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(0.9, t, 1.2); // slow fade-in
    if (!this.tickTimer) {
      this.tickTimer = window.setInterval(() => this.tick(), 2000);
    }
    this.applyMood();
    return true;
  }

  async stop() {
    if (!this.ctx) return;
    this.playing = false;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(0, t, 0.35); // fade, never click
    window.setTimeout(() => {
      if (!this.playing && this.ctx) this.ctx.suspend();
    }, 1200);
  }

  /** Story progress 0..1 from the scroll timeline. */
  setMood(progress) {
    this.mood = progress;
    this.applyMood();
  }

  applyMood() {
    if (!this.ctx || !this.filter) return;
    const t = this.ctx.currentTime;
    // Filter opens as the story darkens: 380 Hz hero -> ~1250 Hz finale.
    this.filter.frequency.setTargetAtTime(380 + this.mood * 870, t, 0.8);
    // Dissonance only arrives with ZERO (progress > 0.78).
    const shimmer = Math.max(0, (this.mood - 0.78) / 0.22) * 0.016;
    this.shimmerGain.gain.setTargetAtTime(shimmer, t, 0.8);
  }
}

export const ambient = new AmbientEngine();
