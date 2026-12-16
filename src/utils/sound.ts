class SoundEngine {
  private ctx: AudioContext | null = null;
  public enabled: boolean = true;

  private ensureContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume: number = 0.14,
    delay: number = 0,
    endFreq?: number
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playDiceRoll() {
    // Tactile wooden rattle clicks
    const clicks = [0, 0.06, 0.13, 0.21, 0.3, 0.4];
    clicks.forEach((delay, idx) => {
      const base = 260 + (idx % 3) * 90 + Math.random() * 45;
      this.playTone(base, 0.045, 'triangle', 0.1, delay, base * 0.65);
    });
  }

  playDiceLand(isSix: boolean) {
    if (isSix) {
      this.playTone(523.25, 0.12, 'triangle', 0.16, 0);
      this.playTone(659.25, 0.14, 'triangle', 0.16, 0.07);
      this.playTone(783.99, 0.22, 'sine', 0.18, 0.14);
    } else {
      this.playTone(320, 0.08, 'sine', 0.12, 0, 220);
    }
  }

  playStepHop(stepIndex: number) {
    const pitch = 380 + Math.min(stepIndex, 10) * 22;
    this.playTone(pitch, 0.065, 'sine', 0.11, 0, pitch * 1.15);
  }

  playTokenUnlock() {
    this.playTone(440, 0.1, 'triangle', 0.14, 0);
    this.playTone(587.33, 0.16, 'triangle', 0.16, 0.08);
  }

  playSafeZone() {
    this.playTone(587.33, 0.12, 'sine', 0.12, 0);
    this.playTone(880, 0.18, 'sine', 0.11, 0.07);
  }

  playCapture() {
    this.playTone(340, 0.14, 'sawtooth', 0.13, 0, 110);
    this.playTone(520, 0.18, 'triangle', 0.16, 0.09, 780);
  }

  playReachHome() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.22, 'triangle', 0.15, idx * 0.075);
    });
  }

  playNoMoves() {
    this.playTone(260, 0.12, 'sine', 0.1, 0, 190);
  }

  playVictory() {
    const melody = [
      { f: 523.25, d: 0.14, t: 0 },
      { f: 659.25, d: 0.14, t: 0.12 },
      { f: 783.99, d: 0.14, t: 0.24 },
      { f: 1046.5, d: 0.32, t: 0.36 },
      { f: 783.99, d: 0.14, t: 0.56 },
      { f: 1046.5, d: 0.45, t: 0.7 },
    ];
    melody.forEach((m) => this.playTone(m.f, m.d, 'triangle', 0.17, m.t));
  }
}

export const soundEngine = new SoundEngine();
