// Moteur de rendu Canvas 2D déterministe : une image = f(temps, notes, thème).
// Aucun état entre deux images => l'aperçu et l'export vidéo sont identiques,
// et on peut rendre hors-ligne image par image.
import { autoRange, buildKeyboard, isBlack } from "./keyboard.js";
import { THEMES } from "./themes.js";

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const TAU = Math.PI * 2;

function rnd(seed) {
  let x = Math.imul((seed | 0) ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

function rr(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function rrBottom(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.closePath();
}
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

// ---------------------------------------------------------------- préparation
function prep(project, cache) {
  if (cache.prepNotes === project.notes) return cache.prep;
  const notes = [...project.notes].sort((a, b) => a.start - b.start);
  let maxDur = 0;
  for (const n of notes) maxDur = Math.max(maxDur, n.dur);
  cache.prepNotes = project.notes;
  cache.prep = { notes, maxDur };
  return cache.prep;
}
function firstIndexAtOrAfter(notes, time) {
  let lo = 0, hi = notes.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (notes[m].start < time) lo = m + 1; else hi = m; }
  return lo;
}

// ---------------------------------------------------------------- mise en page
export function getLayout(W, H, project, cache) {
  const { notes } = prep(project, cache);
  const [lo, hi] = autoRange(notes, project.rangeMode || "auto");
  const key = `${W}x${H}|${lo}-${hi}|${project.theme}`;
  if (cache.layout && cache.layout.key === key) return cache.layout;
  const portrait = H >= W;
  const s = Math.min(W, H) / 1080;
  const kb = buildKeyboard(lo, hi, W);
  const kbH = clamp(kb.wk * 4.8, H * (portrait ? 0.06 : 0.07), H * (portrait ? 0.095 : 0.15));
  const L = {
    key, W, H, s, portrait, kb, kbH,
    textScale: portrait ? 1 : 0.62,
    fallTop: H * (portrait ? 0.31 : 0.27),
    kbTop: H * (portrait ? 0.70 : 0.78),
    creditY: H * (portrait ? 0.905 : 0.965)
  };
  L.fallH = L.kbTop - L.fallTop;
  cache.layout = L;
  cache.staticLayer = null;
  cache.noteLayer = null;
  return L;
}

// ---------------------------------------------------------------- texte
function setSpacing(ctx, px) { if ("letterSpacing" in ctx) ctx.letterSpacing = `${px}px`; }
function fit(ctx, fontFn, text, basePx, maxW) {
  let px = basePx;
  for (let i = 0; i < 40; i++) {
    ctx.font = fontFn(px);
    if (ctx.measureText(text).width <= maxW) break;
    px *= 0.94;
  }
  return px;
}
function wrap(ctx, text, maxW) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = "";
  for (const w of words) {
    const test = cur ? cur + " " + w : w;
    if (ctx.measureText(test).width > maxW && cur) { lines.push(cur); cur = w; } else cur = test;
  }
  if (cur) lines.push(cur);
  return lines;
}
function drawText(ctx, text, x, y, color, glow, blur) {
  ctx.fillStyle = color;
  if (glow) { ctx.shadowColor = glow; ctx.shadowBlur = blur; }
  ctx.fillText(text, x, y);
  ctx.shadowBlur = 0; ctx.shadowColor = "transparent";
}

function buildStatic(L, project, th, cache) {
  const c = cache.createCanvas(L.W, L.H);
  const ctx = c.getContext("2d");
  const { W, H, s } = L;
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, th.bgTop); g.addColorStop(1, th.bgBottom);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

  if (th.id === "aurora") {
    const r1 = ctx.createRadialGradient(W * 0.5, L.kbTop, 0, W * 0.5, L.kbTop, W * 0.95);
    r1.addColorStop(0, "rgba(255,90,210,0.30)"); r1.addColorStop(0.45, "rgba(120,60,255,0.14)"); r1.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = r1; ctx.fillRect(0, 0, W, H);
    const r2 = ctx.createRadialGradient(W * 0.12, H * 0.08, 0, W * 0.12, H * 0.08, W * 0.7);
    r2.addColorStop(0, "rgba(40,200,255,0.22)"); r2.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = r2; ctx.fillRect(0, 0, W, H);
  }
  if (th.ornament === "moon") {
    const R = W * 0.052, cx = W - R * 0.55, cy = L.fallTop + R * 1.7;
    const m = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.3, R * 0.1, cx, cy, R);
    m.addColorStop(0, "#b8735a"); m.addColorStop(0.5, "#6a2d28"); m.addColorStop(1, "#150808");
    ctx.fillStyle = m; ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fill();
    const halo = ctx.createRadialGradient(cx, cy, R * 0.9, cx, cy, R * 1.8);
    halo.addColorStop(0, "rgba(200,90,60,0.22)"); halo.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(cx, cy, R * 1.8, 0, TAU); ctx.fill();
  }

  // textes
  ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
  const ts = L.textScale, maxW = W * 0.88;
  let y = H * (L.portrait ? 0.062 : 0.045);
  const title = (project.title || "").trim();
  const sub = (project.subtitle || "").trim();
  const cap = (project.caption || "").trim();
  if (title) {
    setSpacing(ctx, 4 * s * ts);
    const px = fit(ctx, th.fonts.title, title, 150 * s * ts, maxW);
    ctx.font = th.fonts.title(px);
    y += px * 0.92;
    drawText(ctx, title, W / 2, y, th.text.title, th.text.glow, 24 * s * ts);
    y += px * 0.12;
  }
  if (sub) {
    setSpacing(ctx, 0);
    const px = fit(ctx, th.fonts.sub, sub, 108 * s * ts, maxW);
    ctx.font = th.fonts.sub(px);
    y += px * 0.95;
    drawText(ctx, sub, W / 2, y, th.text.sub, th.text.glow, 14 * s * ts);
    y += px * 0.12;
  }
  if (cap) {
    const px = 46 * s * ts;
    ctx.font = th.fonts.cap(px);
    setSpacing(ctx, px * 0.07);
    const lines = wrap(ctx, cap, maxW).slice(0, 3);
    y += px * 0.55;
    for (const ln of lines) { y += px * 1.18; drawText(ctx, ln, W / 2, y, th.text.cap, null, 0); }
  }
  const credit = (project.credit || "").trim();
  if (credit) {
    const px = 34 * s * (L.portrait ? 1 : 0.8);
    ctx.font = th.fonts.credit(px);
    setSpacing(ctx, px * 0.22);
    drawText(ctx, credit, W / 2, L.creditY, th.text.credit, "rgba(0,0,0,0.6)", 6 * s);
  }
  setSpacing(ctx, 0);
  return c;
}

// ---------------------------------------------------------------- notes actives
function collectActive(notes, maxDur, t) {
  const active = new Map(); // pitch -> {age, vel, remaining}
  const i0 = firstIndexAtOrAfter(notes, t - maxDur - 0.2);
  for (let i = i0; i < notes.length; i++) {
    const n = notes[i];
    if (n.start > t) break;
    const end = n.start + n.dur;
    if (t <= end + 0.15) {
      const prev = active.get(n.pitch);
      if (!prev || n.start > prev.start) active.set(n.pitch, { start: n.start, age: t - n.start, vel: n.vel, release: t > end ? (t - end) : 0 });
    }
  }
  return active;
}
const flashOf = (a) => (a.release > 0 ? Math.max(0, 1 - a.release / 0.15) * 0.5 : 0.55 + 0.45 * Math.exp(-a.age * 7));

// ---------------------------------------------------------------- image
export function drawFrame(ctx, W, H, t, project, cache) {
  const th = THEMES[project.theme] || THEMES.neon;
  const { notes, maxDur } = prep(project, cache);
  const L = getLayout(W, H, project, cache);
  const { s, kb, kbTop, kbH, fallTop, fallH } = L;
  const fall = Math.max(1, project.fall || 3);
  const pxSec = fallH / fall;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over"; ctx.shadowBlur = 0;

  const sig = `${project.fontsKey || ""}|${project.title}|${project.subtitle}|${project.caption}|${project.credit}|${project.theme}|${L.key}`;
  if (!cache.staticLayer || cache.staticSig !== sig) { cache.staticLayer = buildStatic(L, project, th, cache); cache.staticSig = sig; }
  ctx.drawImage(cache.staticLayer, 0, 0);

  // étoiles (aurore)
  if (th.ornament === "stars") {
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 90; i++) {
      const bx = rnd(i * 7 + 1) * W, by0 = rnd(i * 7 + 2);
      const sp = 6 + rnd(i * 7 + 3) * 16;
      const y = ((by0 * H - t * sp * s) % H + H) % H;
      if (y > fallTop - 40 * s && y < kbTop + kbH) continue;
      const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * (1 + rnd(i * 7 + 4) * 2.5) + i));
      const r = (0.8 + rnd(i * 7 + 5) * 2.2) * s;
      ctx.fillStyle = `rgba(${200 + rnd(i) * 55 | 0},${190 + rnd(i + 9) * 50 | 0},255,${0.45 * tw})`;
      ctx.beginPath(); ctx.arc(bx, y, r, 0, TAU); ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";
  }

  // lignes d'octaves
  ctx.fillStyle = th.lane;
  for (const k of kb.keys) if (!k.black && k.p % 12 === 0) ctx.fillRect(Math.round(k.x), fallTop, Math.max(1, s), fallH);

  // ----- notes qui tombent (calque séparé pour le fondu en haut)
  if (!cache.noteLayer) cache.noteLayer = cache.createCanvas(W, Math.ceil(fallH));
  const lctx = cache.noteLayer.getContext("2d");
  lctx.setTransform(1, 0, 0, 1, 0, 0);
  lctx.globalCompositeOperation = "source-over"; lctx.clearRect(0, 0, W, fallH);
  lctx.translate(0, -fallTop);
  const iStart = firstIndexAtOrAfter(notes, t - maxDur - 0.05);
  for (let i = iStart; i < notes.length; i++) {
    const n = notes[i];
    if (n.start > t + fall) break;
    const end = n.start + n.dur;
    if (end < t) continue;
    const k = kb.byPitch.get(n.pitch);
    if (!k) continue;
    const yB = Math.min(kbTop, kbTop - (n.start - t) * pxSec);
    const yT = kbTop - (end - t) * pxSec;
    const minH = 12 * s;
    const h = Math.max(minH, yB - yT);
    const top = yB - h;
    if (yB < fallTop - 4 || top > kbTop) continue;
    const w = k.black ? k.w * 0.92 : kb.wk * 0.7;
    const x = k.x + k.w / 2 - w / 2;
    const look = th.noteLook(n);
    const playing = n.start <= t;
    const radius = Math.min(w * 0.32, 14 * s);
    lctx.globalCompositeOperation = "lighter";
    const gl = playing ? 1.7 : 1;
    lctx.lineWidth = 11 * s; lctx.strokeStyle = rgba(look.glow, 0.09 * gl); rr(lctx, x, top, w, h, radius); lctx.stroke();
    lctx.lineWidth = 6 * s; lctx.strokeStyle = rgba(look.glow, 0.17 * gl); lctx.stroke();
    lctx.globalCompositeOperation = "source-over";
    if (look.filled) {
      const fg = lctx.createLinearGradient(0, top, 0, top + h);
      fg.addColorStop(0, look.fillTop); fg.addColorStop(1, look.fillBot);
      lctx.fillStyle = fg; lctx.globalAlpha = playing ? 0.95 : 0.78; rr(lctx, x, top, w, h, radius); lctx.fill(); lctx.globalAlpha = 1;
      lctx.lineWidth = 1.6 * s; lctx.strokeStyle = "rgba(255,255,255,0.85)"; lctx.stroke();
      lctx.fillStyle = "rgba(255,255,255,0.35)"; rr(lctx, x + w * 0.16, top + 3 * s, w * 0.14, Math.max(2, h - 6 * s), w * 0.07); lctx.fill();
    } else {
      lctx.fillStyle = playing ? rgba(look.glow, 0.42) : look.fill;
      rr(lctx, x, top, w, h, radius); lctx.fill();
      lctx.lineWidth = 2.8 * s; lctx.strokeStyle = look.stroke; rr(lctx, x, top, w, h, radius); lctx.stroke();
    }
  }
  lctx.setTransform(1, 0, 0, 1, 0, 0);
  lctx.globalCompositeOperation = "destination-in";
  const fadeLen = Math.min(fallH * 0.35, 210 * s);
  const mask = lctx.createLinearGradient(0, 0, 0, fadeLen);
  mask.addColorStop(0, "rgba(0,0,0,0)"); mask.addColorStop(1, "rgba(0,0,0,1)");
  lctx.fillStyle = mask; lctx.fillRect(0, 0, W, fallH);
  lctx.globalCompositeOperation = "source-over";
  ctx.drawImage(cache.noteLayer, 0, fallTop);

  // ----- état des touches
  const active = collectActive(notes, maxDur, t);

  // ----- lueur de la ligne de frappe
  ctx.globalCompositeOperation = "lighter";
  const band = ctx.createLinearGradient(0, kbTop - 30 * s, 0, kbTop + 8 * s);
  band.addColorStop(0, rgba(th.lit, 0)); band.addColorStop(1, rgba(th.lit, 0.16 + Math.min(0.2, active.size * 0.02)));
  ctx.fillStyle = band; ctx.fillRect(0, kbTop - 30 * s, W, 38 * s);
  for (const [pitch, a] of active) {
    const k = kb.byPitch.get(pitch); if (!k) continue;
    const cx = k.x + k.w / 2, r = kb.wk * 3.6, f = flashOf(a);
    const rg = ctx.createRadialGradient(cx, kbTop, 0, cx, kbTop, r);
    const col = th.id === "aurora" ? th.noteLook({ pitch, vel: a.vel }).glow : th.lit;
    rg.addColorStop(0, rgba(col, 0.55 * f)); rg.addColorStop(1, rgba(col, 0));
    ctx.fillStyle = rg; ctx.fillRect(cx - r, kbTop - r, r * 2, r * 2);
  }
  ctx.globalCompositeOperation = "source-over";
  const lg = ctx.createLinearGradient(0, 0, W, 0);
  th.line.forEach((c, i) => lg.addColorStop(i / (th.line.length - 1), c));
  ctx.fillStyle = lg; ctx.globalAlpha = 0.95; ctx.fillRect(0, kbTop - 1.5 * s, W, 3 * s); ctx.globalAlpha = 1;

  // ----- clavier
  const drawKey = (k, black) => {
    const a = active.get(k.p);
    const lit = a ? clamp(flashOf(a), 0, 1) : 0;
    const press = a && !a.release ? kbH * 0.012 : 0;
    const x = k.x, y = kbTop + press, w = k.w;
    const h = black ? kbH * 0.62 : kbH - press;
    const grad = ctx.createLinearGradient(0, y, 0, y + h);
    const base = black ? th.blackKey : th.whiteKey;
    grad.addColorStop(0, base[0]); grad.addColorStop(1, base[1]);
    ctx.fillStyle = grad;
    rrBottom(ctx, x, y, w, h, black ? w * 0.18 : w * 0.14); ctx.fill();
    if (lit > 0.01) {
      const lc = black ? th.keyLitBlack : th.keyLitWhite;
      const lgk = ctx.createLinearGradient(0, y, 0, y + h);
      lgk.addColorStop(0, lc[0]); lgk.addColorStop(1, lc[1]);
      ctx.globalAlpha = Math.min(1, lit * (th.id === "aurora" ? 0.9 : 0.95));
      ctx.fillStyle = lgk; rrBottom(ctx, x, y, w, h, black ? w * 0.18 : w * 0.14); ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (!black) { ctx.fillStyle = th.whiteKeyEdge; ctx.fillRect(x + w - Math.max(1, s * 1.2), y, Math.max(1, s * 1.2), h); }
    else { ctx.fillStyle = "rgba(255,255,255,0.10)"; ctx.fillRect(x + w * 0.18, y, w * 0.12, h * 0.86); }
  };
  for (const k of kb.keys) if (!k.black) drawKey(k, false);
  for (const k of kb.keys) if (k.black) drawKey(k, true);
  // ombre sous le clavier
  const sh = ctx.createLinearGradient(0, kbTop + kbH, 0, kbTop + kbH + 40 * s);
  sh.addColorStop(0, "rgba(0,0,0,0.55)"); sh.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = sh; ctx.fillRect(0, kbTop + kbH, W, 40 * s);

  // lueur diffusée sous le clavier
  ctx.globalCompositeOperation = "lighter";
  for (const [pitch, a] of active) {
    const k = kb.byPitch.get(pitch); if (!k) continue;
    const cx = k.x + k.w / 2, cy = kbTop + kbH, r = kb.wk * 3.2, f = flashOf(a) * 0.3;
    const col = th.id === "aurora" ? th.noteLook({ pitch, vel: a.vel }).glow : th.lit;
    const rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    rg.addColorStop(0, rgba(col, f)); rg.addColorStop(1, rgba(col, 0));
    ctx.fillStyle = rg; ctx.fillRect(cx - r, cy, r * 2, r * 1.2);
  }

  // ----- étincelles / ondes (tout est fonction du temps)
  const sp = th.spark;
  const j0 = firstIndexAtOrAfter(notes, t - sp.life - 0.02);
  for (let i = j0; i < notes.length; i++) {
    const n = notes[i];
    if (n.start > t) break;
    const age0 = t - n.start;
    const k = kb.byPitch.get(n.pitch); if (!k) continue;
    const cx = k.x + k.w / 2;
    const col = th.id === "aurora" ? th.noteLook(n).glow : th.lit;
    if (th.ring && age0 < 0.7) {
      const q = age0 / 0.7, rad = kb.wk * (0.6 + q * 3.2);
      ctx.strokeStyle = rgba(col, 0.55 * (1 - q) * (0.5 + n.vel * 0.5)); ctx.lineWidth = (3 - q * 2) * s;
      ctx.beginPath(); ctx.ellipse(cx, kbTop, rad, rad * 0.3, 0, 0, TAU); ctx.stroke();
    }
    const count = sp.count(n.vel);
    for (let q = 0; q < count; q++) {
      const seed = i * 977 + q * 31;
      const delay = rnd(seed + 1) * 0.12;
      const age = age0 - delay;
      if (age < 0 || age > sp.life) continue;
      const u = age / sp.life;
      const vx = (rnd(seed + 2) - 0.5) * 220 * s;
      const vy = (70 + rnd(seed + 3) * 330) * s;
      const px = cx + (rnd(seed + 4) - 0.5) * k.w + vx * age;
      const py = kbTop - 3 * s - vy * age * (1 - 0.45 * u) + 40 * s * age * age;
      const alpha = Math.pow(1 - u, 1.5) * (0.55 + 0.45 * Math.sin(age * 38 + q));
      if (alpha <= 0.02) continue;
      const r = (0.9 + rnd(seed + 5) * 2.4) * s;
      const c = sp.color(rnd(seed + 6));
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.fillStyle = c;
      if (sp.kind === "star") {
        const L2 = r * 4.2;
        ctx.strokeStyle = c; ctx.lineWidth = Math.max(1, r * 0.55);
        ctx.beginPath(); ctx.moveTo(px - L2, py); ctx.lineTo(px + L2, py); ctx.moveTo(px, py - L2); ctx.lineTo(px, py + L2); ctx.stroke();
        ctx.beginPath(); ctx.arc(px, py, r * 0.9, 0, TAU); ctx.fill();
      } else {
        ctx.beginPath(); ctx.arc(px, py, r, 0, TAU); ctx.fill();
        ctx.globalAlpha = clamp(alpha * 0.22, 0, 1);
        ctx.beginPath(); ctx.arc(px, py, r * 3, 0, TAU); ctx.fill();
      }
    }
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
}

export { prep as prepareProject };
