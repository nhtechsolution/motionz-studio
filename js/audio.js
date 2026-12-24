// WebAudio engine: voiceover playback + procedural background music + SFX.
// Used for both live preview and real-time video export.

const PROG = [
  { root: 110.0, chord: [0, 3, 7] },   // Am
  { root: 87.31, chord: [0, 4, 7] },   // F
  { root: 130.81, chord: [0, 4, 7] },  // C
  { root: 98.0, chord: [0, 4, 7] },    // G
];

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.buffer = null;
    this.nodes = [];
    this.noise = null;
    this.voiceSrc = null;
  }

  ensure() {
    if (this.ctx) return this.ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) throw new Error('এই ব্রাউজারে AudioContext নেই');
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.9;
    this.dest = this.ctx.createMediaStreamDestination();
    this.master.connect(this.dest);
    this.master.connect(this.ctx.destination);
    this.voiceGain = this.ctx.createGain();
    this.voiceGain.connect(this.master);
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.22;
    this.musicGain.connect(this.master);
    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 0.5;
    this.sfxGain.connect(this.master);
    return this.ctx;
  }

  async decodeFile(file) {
    const ab = await file.arrayBuffer();
    const ctx = this.ensure();
    return await new Promise((res, rej) => {
      ctx.decodeAudioData(ab, res, (e) => rej(e || new Error('অডিও পড়া যায়নি')));
    });
  }

  setVoice(buffer) {
    this.buffer = buffer || null;
  }

  get voiceDuration() {
    return this.buffer ? this.buffer.duration : 0;
  }

  stop() {
    for (const n of this.nodes) {
      try { n.stop(0); } catch { /* already stopped */ }
    }
    this.nodes = [];
    try { this.voiceSrc && this.voiceSrc.stop(0); } catch { /* noop */ }
    this.voiceSrc = null;
  }

  /** Start playback at `offset` seconds into the timeline. Returns the audio context base time. */
  start({ offset = 0, duration = 10, music = true, sfx = true, scenes = [], baseTime = null } = {}) {
    const ctx = this.ensure();
    this.stop();
    const t0 = baseTime != null ? baseTime : ctx.currentTime + 0.06;
    if (this.buffer) {
      try {
        const src = ctx.createBufferSource();
        src.buffer = this.buffer;
        src.connect(this.voiceGain);
        const safeOffset = Math.max(0, Math.min(offset, Math.max(0, this.buffer.duration - 0.02)));
        src.start(Math.max(t0, ctx.currentTime), safeOffset);
        this.voiceSrc = src;
        this.nodes.push(src);
      } catch (e) {
        console.warn('voice start failed', e);
      }
    }
    if (music) this.scheduleMusic(t0, duration);
    if (sfx) this.scheduleSfx(t0, offset, duration, scenes);
    return t0;
  }

  scheduleMusic(t0, duration) {
    const ctx = this.ctx;
    const chordLen = 2.4;
    const beat = 0.3;
    let i = 0;
    let t = t0;
    let guard = 0;
    while (t < t0 + duration + 0.5 && guard++ < 400) {
      const ch = PROG[i % PROG.length];
      ch.chord.forEach((semi) => {
        const f = ch.root * Math.pow(2, semi / 12);
        const o = ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.value = f;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 760;
        const g = ctx.createGain();
        const start = t;
        const end = t + chordLen + 0.5;
        g.gain.setValueAtTime(0.0001, start);
        g.gain.linearRampToValueAtTime(0.15, start + 0.5);
        g.gain.setValueAtTime(0.15, Math.max(start + 0.55, end - 0.9));
        g.gain.linearRampToValueAtTime(0.0001, end);
        o.connect(lp);
        lp.connect(g);
        g.connect(this.musicGain);
        try { o.start(Math.max(start, ctx.currentTime)); o.stop(end + 0.05); } catch { /* noop */ }
        this.nodes.push(o);
      });
      const steps = Math.round(chordLen / beat);
      for (let b = 0; b < steps; b++) {
        const at = t + b * beat;
        if (at >= t0 + duration) break;
        const semi = ch.chord[(b * 2 + i) % ch.chord.length] + 12;
        const freq = ch.root * Math.pow(2, semi / 12) * 2;
        this.pluck(at, freq, 0.075);
      }
      t += chordLen;
      i++;
    }
  }

  pluck(at, freq, gain) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = freq;
    const g = ctx.createGain();
    const start = Math.max(at, ctx.currentTime);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(gain, start + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, start + 0.26);
    o.connect(g);
    g.connect(this.musicGain);
    try { o.start(start); o.stop(start + 0.3); } catch { /* noop */ }
    this.nodes.push(o);
  }

  scheduleSfx(t0, offset, duration, scenes) {
    if (!Array.isArray(scenes)) return;
    scenes.forEach((sc, i) => {
      const rel = sc.start - offset;
      if (rel < -0.05 || rel > duration) return;
      const at = t0 + Math.max(0, rel);
      if (i > 0 || offset === 0) this.whoosh(at - 0.12 < t0 ? at : at - 0.12);
      if (sc.kind === 'stat' || sc.kind === 'title' || sc.kind === 'quote') this.pop(at + 0.06);
    });
  }

  makeNoise() {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * 0.5);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  whoosh(at) {
    try {
      const ctx = this.ctx;
      const start = Math.max(at, ctx.currentTime);
      const src = ctx.createBufferSource();
      if (!this.noise) this.noise = this.makeNoise();
      src.buffer = this.noise;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 1.1;
      bp.frequency.setValueAtTime(450, start);
      bp.frequency.exponentialRampToValueAtTime(2600, start + 0.28);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(0.42, start + 0.12);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.42);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.sfxGain);
      src.start(start, 0.02);
      src.stop(start + 0.5);
      this.nodes.push(src);
    } catch { /* noop */ }
  }

  pop(at) {
    try {
      const ctx = this.ctx;
      const start = Math.max(at, ctx.currentTime);
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(760, start);
      o.frequency.exponentialRampToValueAtTime(1180, start + 0.1);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(0.32, start + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
      o.connect(g);
      g.connect(this.sfxGain);
      o.start(start);
      o.stop(start + 0.2);
      this.nodes.push(o);
    } catch { /* noop */ }
  }
}
