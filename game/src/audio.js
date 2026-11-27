// SKYROOT's sounds, all synthesised at play time: no audio files, nothing fetched. The context is
// created on the first gesture that needs it (a click to start, a dig, a jump), because browsers
// only let audio begin from a user gesture, and every sound is a short oscillator group with its
// own gain envelope through one quiet master bus.

export class AudioSys {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
  }

  /** Create or resume the context. Safe to call from every sound and from a click handler. */
  resume() {
    if (!this.ctx) {
      const Ctor = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
      if (!Ctor) return null;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.22;
      this.master.connect(this.ctx.destination);
      this.noiseBuffer = this.makeNoise();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  makeNoise() {
    const ctx = this.ctx;
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.4), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  /** One oscillator note with an attack/decay envelope. */
  tone({ freq, endFreq, type = 'sine', duration = 0.18, gain = 0.5, delay = 0 }) {
    const ctx = this.resume();
    if (!ctx) return;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + duration);
    amp.gain.setValueAtTime(0.0001, start);
    amp.gain.exponentialRampToValueAtTime(gain, start + Math.min(0.02, duration * 0.2));
    amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(amp);
    amp.connect(this.master);
    osc.start(start);
    osc.stop(start + duration + 0.05);
  }

  /** One burst of filtered noise, for thuds and clicks. */
  noise({ duration = 0.12, gain = 0.4, cutoff = 900, type = 'lowpass', delay = 0 }) {
    const ctx = this.resume();
    if (!ctx || !this.noiseBuffer) return;
    const start = ctx.currentTime + delay;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(cutoff, start);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(gain, start);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.connect(filter);
    filter.connect(amp);
    amp.connect(this.master);
    source.start(start);
    source.stop(start + duration + 0.02);
  }

  /** A block gives way: a low thud with a little grit on top. */
  playDig() {
    this.tone({ freq: 120, endFreq: 58, type: 'sine', duration: 0.16, gain: 0.55 });
    this.noise({ duration: 0.09, gain: 0.32, cutoff: 620 });
  }

  /** A block set down: a short wooden click. */
  playPlace() {
    this.tone({ freq: 340, endFreq: 210, type: 'triangle', duration: 0.08, gain: 0.32 });
    this.noise({ duration: 0.04, gain: 0.18, cutoff: 2200, type: 'highpass' });
  }

  /** A sky crystal collected: a bright rising arpeggio. */
  playCrystal() {
    this.tone({ freq: 784, type: 'sine', duration: 0.22, gain: 0.32 });
    this.tone({ freq: 1175, type: 'sine', duration: 0.26, gain: 0.26, delay: 0.07 });
    this.tone({ freq: 1568, type: 'sine', duration: 0.4, gain: 0.22, delay: 0.14 });
    this.tone({ freq: 2093, type: 'sine', duration: 0.35, gain: 0.1, delay: 0.2 });
  }

  /** The portal waking up: a soft, slowly breathing low hum. */
  playPortal() {
    this.tone({ freq: 110, type: 'sine', duration: 1.1, gain: 0.3 });
    this.tone({ freq: 164.8, type: 'sine', duration: 1.2, gain: 0.2, delay: 0.05 });
    this.tone({ freq: 220, endFreq: 247, type: 'triangle', duration: 1.0, gain: 0.14, delay: 0.1 });
    this.tone({ freq: 330, type: 'sine', duration: 0.9, gain: 0.07, delay: 0.2 });
  }

  /** A jump: a quick upward blip. */
  playJump() {
    this.tone({ freq: 320, endFreq: 720, type: 'sine', duration: 0.12, gain: 0.18 });
  }
}
