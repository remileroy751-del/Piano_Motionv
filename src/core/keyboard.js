// Géométrie du clavier de piano, alignée sur la largeur de la vidéo.
const WHITE = new Set([0, 2, 4, 5, 7, 9, 11]);
export const isBlack = (p) => !WHITE.has(((p % 12) + 12) % 12);

// Choisit l'étendue du clavier : toujours des octaves entières (Do -> Si),
// au minimum 4 octaves, jamais en dehors de A0..C8.
export function autoRange(notes, mode = "auto") {
  if (mode === "full") return [21, 108];
  if (!notes || !notes.length) return [36, 95];
  let mn = 127, mx = 0;
  for (const n of notes) { mn = Math.min(mn, n.pitch); mx = Math.max(mx, n.pitch); }
  let lo = mn - (mn % 12);
  let hi = mx - (mx % 12) + 11;
  while ((hi - lo + 1) / 12 < 4) {
    if (lo - 12 >= 24) lo -= 12;
    if ((hi - lo + 1) / 12 >= 4) break;
    if (hi + 12 <= 107) hi += 12;
    if (lo <= 24 && hi >= 107) break;
  }
  return [Math.max(21, lo), Math.min(108, hi)];
}

const BLACK_SHIFT = { 1: -0.1, 3: 0.1, 6: -0.1, 8: 0, 10: 0.1 };

export function buildKeyboard(lo, hi, W) {
  const whiteIdx = new Map();
  let count = 0;
  for (let p = lo; p <= hi; p++) if (!isBlack(p)) whiteIdx.set(p, count++);
  const wk = W / count;
  const bw = wk * 0.62;
  const keys = [];
  for (let p = lo; p <= hi; p++) {
    if (!isBlack(p)) {
      keys.push({ p, black: false, x: whiteIdx.get(p) * wk, w: wk });
    } else {
      const below = whiteIdx.get(p - 1);
      const cx = ((below ?? -1) + 1) * wk + (BLACK_SHIFT[p % 12] || 0) * wk;
      keys.push({ p, black: true, x: cx - bw / 2, w: bw });
    }
  }
  const byPitch = new Map(keys.map((k) => [k.p, k]));
  return { lo, hi, wk, bw, whites: count, keys, byPitch };
}
