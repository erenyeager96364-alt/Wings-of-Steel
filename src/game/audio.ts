export class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private gasGain: GainNode | null = null;
  private gasFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;
  private muted = false;
  private unlocked = false;

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.gasGain && this.ctx) {
      this.gasGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    }
    if (this.rainGain && this.ctx) {
      this.rainGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
    }
  }

  unlock() {
    if (this.unlocked) {
      if (this.ctx?.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.unlocked = true;

      // Shared white noise buffer for gas, rain, steam, explosions
      const sampleRate = this.ctx.sampleRate;
      const length = sampleRate * 2;
      this.noiseBuffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      // Continuous ODM gas jet bed
      const gasSrc = this.ctx.createBufferSource();
      gasSrc.buffer = this.noiseBuffer;
      gasSrc.loop = true;
      this.gasFilter = this.ctx.createBiquadFilter();
      this.gasFilter.type = 'bandpass';
      this.gasFilter.frequency.value = 1400;
      this.gasFilter.Q.value = 0.8;
      this.gasGain = this.ctx.createGain();
      this.gasGain.gain.value = 0;
      gasSrc.connect(this.gasFilter);
      this.gasFilter.connect(this.gasGain);
      this.gasGain.connect(this.ctx.destination);
      gasSrc.start();

      // Continuous rain ambience bed
      const rainSrc = this.ctx.createBufferSource();
      rainSrc.buffer = this.noiseBuffer;
      rainSrc.loop = true;
      const rainFilter = this.ctx.createBiquadFilter();
      rainFilter.type = 'lowpass';
      rainFilter.frequency.value = 950;
      this.rainGain = this.ctx.createGain();
      this.rainGain.gain.value = 0;
      rainSrc.connect(rainFilter);
      rainFilter.connect(this.rainGain);
      this.rainGain.connect(this.ctx.destination);
      rainSrc.start();
    } catch {
      // Audio unavailable
    }
  }

  updateAmbience(gasIntensity: number, rainLevel: number) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const targetGas = this.muted ? 0 : Math.min(0.16, gasIntensity * 0.14);
    this.gasGain?.gain.setTargetAtTime(targetGas, t, 0.06);
    if (this.gasFilter) {
      this.gasFilter.frequency.setTargetAtTime(900 + gasIntensity * 1900, t, 0.06);
    }
    const targetRain = this.muted ? 0 : Math.min(0.08, rainLevel * 0.08);
    this.rainGain?.gain.setTargetAtTime(targetRain, t, 0.25);
  }

  playHook() {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    // metallic anchor clank
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1180, t);
    osc.frequency.exponentialRampToValueAtTime(340, t + 0.09);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.14, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.13);

    // wire zip
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.setValueAtTime(2200, t);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.09, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    n.connect(f);
    f.connect(ng);
    ng.connect(this.ctx.destination);
    n.start(t);
    n.stop(t + 0.15);
  }

  playSlash(crit: boolean) {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    // Blade air swoosh
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(crit ? 2600 : 1900, t);
    f.frequency.exponentialRampToValueAtTime(420, t + (crit ? 0.28 : 0.18));
    f.Q.value = 1.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(crit ? 0.26 : 0.15, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + (crit ? 0.3 : 0.2));
    n.connect(f);
    f.connect(g);
    g.connect(this.ctx.destination);
    n.start(t);
    n.stop(t + 0.31);

    // Steel harmonic ring
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(crit ? 1560 : 940, t);
    osc.frequency.exponentialRampToValueAtTime(crit ? 480 : 320, t + 0.18);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(crit ? 0.11 : 0.05, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    osc.connect(og);
    og.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.23);

    if (crit) {
      const chime = this.ctx.createOscillator();
      chime.type = 'sine';
      chime.frequency.setValueAtTime(880, t);
      chime.frequency.exponentialRampToValueAtTime(1320, t + 0.09);
      const cg = this.ctx.createGain();
      cg.gain.setValueAtTime(0.14, t);
      cg.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      chime.connect(cg);
      cg.connect(this.ctx.destination);
      chime.start(t);
      chime.stop(t + 0.34);
    }
  }

  playExplosion() {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(680, t);
    f.frequency.exponentialRampToValueAtTime(75, t + 0.72);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.32, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.75);
    n.connect(f);
    f.connect(g);
    g.connect(this.ctx.destination);
    n.start(t);
    n.stop(t + 0.78);

    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(115, t);
    sub.frequency.exponentialRampToValueAtTime(32, t + 0.45);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.3, t);
    sg.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
    sub.connect(sg);
    sg.connect(this.ctx.destination);
    sub.start(t);
    sub.stop(t + 0.5);
  }

  playTitanRoar() {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(112, t);
    osc.frequency.linearRampToValueAtTime(84, t + 0.3);
    osc.frequency.exponentialRampToValueAtTime(48, t + 1.05);
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 260;
    f.Q.value = 2.0;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.22, t + 0.14);
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.15);
    osc.connect(f);
    f.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 1.18);
  }

  playRefill() {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    [520, 690, 880].forEach((freq, idx) => {
      const osc = this.ctx!.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + idx * 0.055);
      const g = this.ctx!.createGain();
      g.gain.setValueAtTime(0.09, t + idx * 0.055);
      g.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.055 + 0.16);
      osc.connect(g);
      g.connect(this.ctx!.destination);
      osc.start(t + idx * 0.055);
      osc.stop(t + idx * 0.055 + 0.18);
    });
  }

  playHitPlayer() {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.25);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.28, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.28);
  }

  dispose() {
    try {
      this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
  }
}
