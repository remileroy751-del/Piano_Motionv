// Lecture audio précise via Web Audio (indépendante du format d'origine :
// l'audio est déjà décodé en PCM par ffmpeg côté Electron).
let ctx = null;
export function getAudioContext() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  return ctx;
}

export class Player {
  constructor() { this.buffer = null; this.src = null; this.offset = 0; this.startedAt = 0; this.playing = false; }
  get duration() { return this.buffer ? this.buffer.duration : 0; }
  setBuffer(b) { this._kill(); this.playing = false; this.buffer = b; this.offset = 0; }
  get time() {
    if (!this.buffer) return 0;
    if (!this.playing) return this.offset;
    return Math.min(this.buffer.duration, this.offset + (getAudioContext().currentTime - this.startedAt));
  }
  async play(from = this.offset) {
    if (!this.buffer) return;
    const c = getAudioContext();
    if (c.state === "suspended") await c.resume();
    this._kill();
    if (from >= this.buffer.duration - 0.02) from = 0;
    const src = c.createBufferSource();
    src.buffer = this.buffer;
    src.connect(c.destination);
    src.onended = () => { if (this.src === src) { this.playing = false; this.offset = this.buffer.duration; this.src = null; } };
    src.start(0, from);
    this.src = src; this.offset = from; this.startedAt = c.currentTime; this.playing = true;
  }
  pause() { if (!this.playing) return; this.offset = this.time; this._kill(); this.playing = false; }
  seek(t) {
    const was = this.playing;
    t = Math.max(0, Math.min(this.duration, t));
    this._kill(); this.playing = false; this.offset = t;
    if (was) this.play(t);
  }
  _kill() {
    if (this.src) { this.src.onended = null; try { this.src.stop(); } catch { /* ignore */ } try { this.src.disconnect(); } catch { /* ignore */ } this.src = null; }
  }
}
