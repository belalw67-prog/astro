/**
 * Procedural Web Audio synthesizer for Orbita.
 * Soft glassy plinks, harmonic ascending merge chimes, and cosmic supernova chords.
 */

const SCALE = [
  261.63, // C4
  293.66, // D4
  329.63, // E4
  392.00, // G4
  440.00, // A4
  523.25, // C5
  587.33, // D5
  659.25, // E5
  783.99, // G5
  880.00, // A5
  1046.50, // C6
  1174.66, // D6
];

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.haptics = true;
    this.lastCollideTs = 0;
  }

  unlock() {
    if (!this.enabled) return null;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!this.ctx) this.ctx = new AC();
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return this.ctx;
    } catch {
      return null;
    }
  }

  setEnabled(v) {
    this.enabled = Boolean(v);
  }

  setHaptics(v) {
    this.haptics = Boolean(v);
  }

  vibrate(pattern) {
    if (!this.haptics) return;
    try {
      if (navigator && typeof navigator.vibrate === 'function') navigator.vibrate(pattern);
    } catch {
      // ignore
    }
  }

  tone(freq, offset, dur, vol = 0.06, type = 'sine', slideTo = null) {
    if (!this.enabled) return;
    const ctx = this.unlock();
    if (!ctx) return;
    const t0 = ctx.currentTime + offset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  playDrop() {
    this.tone(360, 0, 0.075, 0.045, 'sine', 210);
    this.vibrate(8);
  }

  playCollide(speed, tier) {
    const now = performance.now();
    if (now - this.lastCollideTs < 75) return;
    this.lastCollideTs = now;
    const vol = Math.min(0.032, (speed / 600) * 0.03);
    const freq = Math.max(150, 480 - tier * 32);
    this.tone(freq, 0, 0.055, vol, 'triangle', freq * 0.8);
  }

  playMerge(tier, combo) {
    const idx = Math.min(SCALE.length - 3, Math.max(0, tier + Math.min(combo - 1, 2)));
    const f1 = SCALE[idx];
    const f2 = SCALE[Math.min(SCALE.length - 1, idx + 2)];
    this.tone(f1, 0, 0.24, 0.075, 'triangle');
    this.tone(f2, 0.035, 0.3, 0.055, 'sine');
    this.tone(f1 * 2, 0.01, 0.16, 0.02, 'sine');
    this.vibrate(combo >= 2 ? [14, 18, 22] : 16);
  }

  playSupernova() {
    [261.63, 392.0, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.tone(f, i * 0.045, 0.72, 0.075, 'triangle');
      this.tone(f * 1.5, i * 0.045, 0.35, 0.018, 'sine');
    });
    this.vibrate([25, 30, 35, 30, 50]);
  }

  playDiscovery() {
    this.tone(587.33, 0, 0.2, 0.06, 'triangle');
    this.tone(880.0, 0.07, 0.34, 0.07, 'sine');
  }

  playSwap() {
    this.tone(440, 0, 0.065, 0.035, 'sine', 580);
  }

  playNudge() {
    this.tone(180, 0, 0.14, 0.06, 'triangle', 95);
    this.vibrate(25);
  }

  playClick() {
    this.tone(560, 0, 0.04, 0.028, 'sine', 640);
  }

  playGameOver() {
    [392.0, 349.23, 311.13, 261.63].forEach((f, i) => {
      this.tone(f, i * 0.1, 0.38, 0.055, 'triangle');
    });
    this.vibrate([20, 40, 20]);
  }
}
