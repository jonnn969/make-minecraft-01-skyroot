// Synthesised audio: every sound in EMBERFALL is built from oscillators and filtered noise bursts,
// so the game ships with no files at all. The context is created on the first real gesture.
export class AudioSys {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.muted = false;
  }

  resume() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.22;
      this.master.connect(this.ctx.destination);

      const length = Math.floor(this.ctx.sampleRate * 0.4);
      this.noiseBuffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  tone({ freq = 440, endFreq = null, type = 'sine', duration = 0.18, gain = 0.5, delay = 0 } = {}) {
    const ctx = this.resume();
    if (!ctx) return;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(1, endFreq), start + duration);
    amp.gain.setValueAtTime(0.0001, start);
    amp.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), start + Math.min(0.02, duration * 0.2));
    amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(amp);
    amp.connect(this.master);
    osc.start(start);
    osc.stop(start + duration + 0.03);
  }

  noise({ duration = 0.12, gain = 0.4, cutoff = 900, type = 'lowpass', delay = 0 } = {}) {
    const ctx = this.resume();
    if (!ctx || !this.noiseBuffer) return;
    const start = ctx.currentTime + delay;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = cutoff;
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(Math.max(0.0002, gain), start);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.connect(filter);
    filter.connect(amp);
    amp.connect(this.master);
    source.start(start);
    source.stop(start + duration + 0.02);
  }

  playDig() {
    this.tone({ freq: 120, endFreq: 58, type: 'sine', duration: 0.18, gain: 0.55 });
    this.noise({ duration: 0.09, gain: 0.25, cutoff: 700 });
  }

  playPlace() {
    this.tone({ freq: 340, endFreq: 210, type: 'triangle', duration: 0.12, gain: 0.35 });
    this.noise({ duration: 0.06, gain: 0.2, cutoff: 2400, type: 'highpass' });
  }

  playShard() {
    const notes = [659, 988, 1319, 1760];
    notes.forEach((freq, i) => {
      this.tone({ freq, type: 'sine', duration: 0.3, gain: 0.32, delay: i * 0.07 });
    });
  }

  playGate() {
    this.tone({ freq: 110, type: 'sine', duration: 1.4, gain: 0.3 });
    this.tone({ freq: 164.8, type: 'sine', duration: 1.2, gain: 0.22, delay: 0.08 });
    this.tone({ freq: 220, endFreq: 247, type: 'triangle', duration: 1.0, gain: 0.18, delay: 0.15 });
    this.tone({ freq: 330, type: 'sine', duration: 0.8, gain: 0.12, delay: 0.3 });
  }

  playJump() {
    this.tone({ freq: 320, endFreq: 720, type: 'sine', duration: 0.12, gain: 0.2 });
  }

  playCrumble() {
    for (let i = 0; i < 3; i++) {
      this.noise({ duration: 0.07, gain: 0.3, cutoff: 2400, type: 'highpass', delay: i * 0.09 });
    }
    this.tone({ freq: 70, endFreq: 45, type: 'sine', duration: 0.5, gain: 0.4 });
  }

  playFall() {
    this.tone({ freq: 880, endFreq: 220, type: 'sine', duration: 0.5, gain: 0.3 });
  }
}
