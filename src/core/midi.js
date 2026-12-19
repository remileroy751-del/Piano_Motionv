// Écriture / lecture MIDI (Standard MIDI File) sans dépendance.
// Format interne d'une note : { start, dur, pitch, vel }  (secondes, 0-127, 0..1)

const PPQ = 480;
const TEMPO_US = 500000; // 120 BPM => 1 seconde = 960 ticks
const TICKS_PER_SEC = (PPQ * 1e6) / TEMPO_US;

function vlq(n) {
  let v = Math.max(0, Math.round(n));
  const out = [v & 0x7f];
  while ((v >>= 7)) out.unshift((v & 0x7f) | 0x80);
  return out;
}
const u32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const u16 = (n) => [(n >>> 8) & 255, n & 255];

export function writeMidi(notes, name = "PianoMotion") {
  const ev = [];
  for (const n of notes) {
    const on = Math.round(n.start * TICKS_PER_SEC);
    const off = Math.max(on + 1, Math.round((n.start + n.dur) * TICKS_PER_SEC));
    const v = Math.max(1, Math.min(127, Math.round((n.vel ?? 0.7) * 127)));
    const p = Math.max(0, Math.min(127, Math.round(n.pitch)));
    ev.push({ t: on, order: 1, bytes: [0x90, p, v] });
    ev.push({ t: off, order: 0, bytes: [0x80, p, 0] });
  }
  ev.sort((a, b) => a.t - b.t || a.order - b.order);
  const body = [];
  const nameBytes = Array.from(new TextEncoder().encode(name));
  body.push(0, 0xff, 0x03, ...vlq(nameBytes.length), ...nameBytes);
  body.push(0, 0xff, 0x51, 3, (TEMPO_US >> 16) & 255, (TEMPO_US >> 8) & 255, TEMPO_US & 255);
  body.push(0, 0xff, 0x58, 4, 4, 2, 24, 8);
  let last = 0;
  for (const e of ev) {
    body.push(...vlq(e.t - last), ...e.bytes);
    last = e.t;
  }
  body.push(0, 0xff, 0x2f, 0);
  return new Uint8Array([
    0x4d, 0x54, 0x68, 0x64, ...u32(6), ...u16(0), ...u16(1), ...u16(PPQ),
    0x4d, 0x54, 0x72, 0x6b, ...u32(body.length), ...body
  ]);
}

export function parseMidi(input) {
  const d = input instanceof Uint8Array ? input : new Uint8Array(input);
  let p = 0;
  const str = (n) => { let s = ""; for (let i = 0; i < n; i++) s += String.fromCharCode(d[p + i]); p += n; return s; };
  const r32 = () => { const v = ((d[p] << 24) | (d[p + 1] << 16) | (d[p + 2] << 8) | d[p + 3]) >>> 0; p += 4; return v; };
  const r16 = () => { const v = (d[p] << 8) | d[p + 1]; p += 2; return v; };
  if (str(4) !== "MThd") throw new Error("Ce fichier n'est pas un MIDI valide.");
  r32();
  r16();
  const ntrk = r16();
  const division = r16();
  if (division & 0x8000) throw new Error("Division SMPTE non prise en charge.");
  const tempos = [{ tick: 0, us: 500000 }];
  const raw = [];
  for (let k = 0; k < ntrk; k++) {
    if (str(4) !== "MTrk") throw new Error("Piste MIDI corrompue.");
    const len = r32();
    const end = p + len;
    let tick = 0, status = 0;
    const open = new Map();
    const rv = () => { let v = 0, b; do { b = d[p++]; v = (v << 7) | (b & 0x7f); } while (b & 0x80); return v; };
    while (p < end) {
      tick += rv();
      let s = d[p];
      if (s & 0x80) { status = s; p++; } else s = status;
      if (s === 0xff) {
        const type = d[p++], l = rv();
        if (type === 0x51 && l === 3) tempos.push({ tick, us: (d[p] << 16) | (d[p + 1] << 8) | d[p + 2] });
        p += l;
      } else if (s === 0xf0 || s === 0xf7) { p += rv(); }
      else {
        const hi = s & 0xf0, ch = s & 15;
        const a = d[p++];
        const b = hi === 0xc0 || hi === 0xd0 ? 0 : d[p++];
        if (ch === 9) continue; // canal 10 = percussions
        const key = ch * 128 + a;
        if (hi === 0x90 && b > 0) {
          if (!open.has(key)) open.set(key, []);
          open.get(key).push({ tick, vel: b / 127 });
        } else if (hi === 0x80 || (hi === 0x90 && b === 0)) {
          const q = open.get(key);
          if (q && q.length) { const o = q.shift(); raw.push({ t0: o.tick, t1: tick, pitch: a, vel: o.vel }); }
        }
      }
    }
    p = end;
  }
  tempos.sort((x, y) => x.tick - y.tick);
  const toSec = (tick) => {
    let sec = 0, prevTick = 0, us = 500000;
    for (const t of tempos) {
      if (t.tick >= tick) break;
      sec += ((t.tick - prevTick) * us) / 1e6 / division;
      prevTick = t.tick; us = t.us;
    }
    return sec + ((tick - prevTick) * us) / 1e6 / division;
  };
  return raw
    .map((n) => { const s = toSec(n.t0); return { start: s, dur: Math.max(0.03, toSec(n.t1) - s), pitch: n.pitch, vel: n.vel }; })
    .sort((a, b) => a.start - b.start || a.pitch - b.pitch);
}
