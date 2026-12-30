/* 비바리움 키퍼 — Web Audio 앰비언스/효과음 (사용자 제스처 후 활성화) */
(function () {
  const BV = (window.BV = window.BV || {});
  class Sound {
    constructor() {
      this.ctx = null; this.on = true; this.buf = null; this.master = null;
      this.roomGain = null; this.roomStarted = false;
    }
    _ensure() {
      if (!this.on) return null;
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        try { this.ctx = new AC(); } catch (e) { return null; }
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.55;
        this.master.connect(this.ctx.destination);
        // 2s noise buffer
        const len = this.ctx.sampleRate * 2;
        const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        this.buf = buf;
      }
      if (this.ctx.state === 'suspended') { try { this.ctx.resume(); } catch (e) {} }
      return this.ctx;
    }
    unlock() { this._ensure(); this._startRoom(); }
    setEnabled(v) { this.on = !!v; if (this.master) this.master.gain.value = v ? 0.55 : 0; }
    _startRoom() {
      if (this.roomStarted || !this.ctx) return;
      this.roomStarted = true;
      const ctx = this.ctx;
      const src = ctx.createBufferSource(); src.buffer = this.buf; src.loop = true;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 220;
      const g = ctx.createGain(); g.gain.value = 0.022;
      src.connect(lp).connect(g).connect(this.master);
      src.start();
      // gentle slow LFO for room air
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
      const lg = ctx.createGain(); lg.gain.value = 0.008;
      lfo.connect(lg).connect(g.gain); lfo.start();
      this.roomGain = g;
    }
    _noise(dur, type, f0, f1, q, gain) {
      const ctx = this._ensure(); if (!ctx) return;
      const t = ctx.currentTime;
      const src = ctx.createBufferSource(); src.buffer = this.buf; src.loop = true;
      const flt = ctx.createBiquadFilter(); flt.type = type; flt.Q.value = q || 1;
      flt.frequency.setValueAtTime(f0, t); flt.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.08, dur * 0.25));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(flt).connect(g).connect(this.master);
      src.start(t); src.stop(t + dur + 0.05);
    }
    _tone(freq, dur, type, gain, when, slideTo) {
      const ctx = this._ensure(); if (!ctx) return;
      const t = ctx.currentTime + (when || 0);
      const o = ctx.createOscillator(); o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(this.master);
      o.start(t); o.stop(t + dur + 0.03);
    }
    mist() { this._noise(1.15, 'bandpass', 4200, 1500, 0.9, 0.16); this._noise(0.5, 'highpass', 6000, 4200, 0.7, 0.05); }
    tap() { this._tone(780, 0.16, 'sine', 0.16, 0, 520); this._tone(1560, 0.09, 'sine', 0.05, 0, 1200); this._noise(0.05, 'highpass', 3000, 2000, 0.8, 0.05); }
    flick() { this._noise(0.07, 'highpass', 5200, 3600, 1.2, 0.035); }
    water() { for (let i = 0; i < 4; i++) this._tone(520 + i * 90 + Math.random() * 60, 0.11, 'sine', 0.05, i * 0.07, 380 + i * 40); }
    eat() { this._tone(140, 0.18, 'sine', 0.22, 0, 70); this._noise(0.22, 'lowpass', 900, 200, 0.8, 0.14); this._tone(110, 0.16, 'sine', 0.16, 0.28, 60); }
    swallow() { this._tone(180, 0.2, 'sine', 0.12, 0, 80); this._noise(0.3, 'lowpass', 700, 200, 0.7, 0.09); }
    shed() { this._noise(0.65, 'bandpass', 2400, 1200, 0.8, 0.09); }
    chime() { this._tone(660, 0.22, 'sine', 0.07, 0, 660); this._tone(880, 0.3, 'sine', 0.05, 0.09, 880); }
    heart() { this._tone(920, 0.12, 'sine', 0.04, 0, 1180); }
  }
  BV.Sound = Sound;
})();
