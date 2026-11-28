// Synthesised sound. No files, no network: every noise is an oscillator or a burst of
// white noise shaped by a short envelope, so the whole soundtrack is a few hundred bytes
// of code. The context is created lazily on the first click, as browsers require.

export class AudioSys {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
  }

  resume() {
    if (!this.ctx) {
      const Ctx = window.AudioContext ?? window.webkitAudioContext;
      if (!Ctx) return null;
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.22;
      this.master.connect(this.ctx.destination);

      const seconds = 0.4;
      const rate = this.ctx.sampleRate;
      this.noiseBuffer = this.ctx.createBuffer(1, Math.floor(rate * seconds), rate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  tone({ freq, endFreq, type = 'sine', duration = 0.18, gain = 0.5, delay = 0 }) {
    const ctx = this.resume();
    if (!ctx) return;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq) osc.frequency.linearRampToValueAtTime(endFreq, start + duration);
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(gain, start + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(env);
    env.connect(this.master);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  noise({ duration = 0.12, gain = 0.4, cutoff = 900, type = 'lowpass', delay = 0 }) {
    const ctx = this.resume();
    if (!ctx || !this.noiseBuffer) return;
    const start = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(cutoff, start);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(gain, start + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    src.connect(filter);
    filter.connect(env);
    env.connect(this.master);
    src.start(start);
    src.stop(start + duration + 0.02);
  }

  playDig() {
    this.tone({ freq: 120, endFreq: 58, type: 'sine', duration: 0.16, gain: 0.5 });
    this.noise({ duration: 0.1, gain: 0.28, cutoff: 700 });
  }

  playPlace() {
    this.tone({ freq: 340, endFreq: 210, type: 'triangle', duration: 0.1, gain: 0.32 });
    this.noise({ duration: 0.07, gain: 0.18, cutoff: 2200, type: 'highpass' });
  }

  playCrystal() {
    const notes = [784, 1175, 1568, 2093];
    notes.forEach((freq, i) => {
      this.tone({ freq, type: 'sine', duration: 0.5, gain: 0.24, delay: i === 0 ? 0 : 0.07 * i });
    });
  }

  playPortal() {
    this.tone({ freq: 110, endFreq: 82, type: 'sine', duration: 1.4, gain: 0.4 });
    this.tone({ freq: 164.8, type: 'sine', duration: 1.2, gain: 0.2, delay: 0.05 });
    this.tone({ freq: 220, endFreq: 247, type: 'triangle', duration: 1.1, gain: 0.16, delay: 0.1 });
    this.tone({ freq: 330, type: 'sine', duration: 0.9, gain: 0.1, delay: 0.16 });
  }

  playJump() {
    this.tone({ freq: 320, endFreq: 720, type: 'sine', duration: 0.14, gain: 0.28 });
  }
}
