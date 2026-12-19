// Deux univers visuels. Toutes les tailles sont exprimées via L.s (échelle).

export const THEMES = {
  neon: {
    id: "neon",
    label: "Nocturne",
    tagline: "Noir profond, clavier bleu glacé, notes de braise.",
    fonts: {
      title: (px) => `600 ${px}px "Cinzel", "Times New Roman", serif`,
      sub: (px) => `400 ${px}px "Pinyon Script", "Brush Script MT", cursive`,
      cap: (px) => `600 ${px}px "Cinzel", "Times New Roman", serif`,
      credit: (px) => `400 ${px}px "Cinzel", serif`
    },
    text: { title: "#ffffff", sub: "#f4efe6", cap: "#ffffff", credit: "rgba(190,196,214,0.55)", glow: "rgba(255,255,255,0.35)" },
    bgTop: "#000000", bgBottom: "#000000",
    whiteKey: ["#9cc4ff", "#5b95ee"], whiteKeyEdge: "rgba(10,30,70,0.55)",
    blackKey: ["#202a40", "#05080f"],
    lane: "rgba(255,255,255,0.055)",
    line: ["#ff7a1a", "#ffd27a", "#ff7a1a"],
    lit: [255, 150, 40],
    keyLitWhite: ["#fff1d0", "#ffa83a"],
    keyLitBlack: ["#ffb347", "#c2570a"],
    noteLook(n) {
      const l = 52 + n.vel * 12;
      return { stroke: `hsl(26 100% ${l}%)`, glow: [255, 120, 20], fill: `rgba(255,110,10,${0.12 + n.vel * 0.12})`, filled: false };
    },
    spark: { kind: "ember", count: (v) => 5 + Math.round(v * 9), life: 1.1, color: (r) => `hsl(${18 + r * 30} 100% ${55 + r * 25}%)` },
    ring: false, ornament: "moon"
  },
  aurora: {
    id: "aurora",
    label: "Aurore",
    tagline: "Nuit violette, notes cristal du cyan au rose, éclats d'étoiles.",
    fonts: {
      title: (px) => `600 ${px}px "Cormorant Garamond", Georgia, serif`,
      sub: (px) => `italic 500 ${px}px "Cormorant Garamond", Georgia, serif`,
      cap: (px) => `600 ${px}px "Cinzel", Georgia, serif`,
      credit: (px) => `500 ${px}px "Cormorant Garamond", Georgia, serif`
    },
    text: { title: "#fff4ff", sub: "#ffc6ec", cap: "#d7e9ff", credit: "rgba(210,190,255,0.6)", glow: "rgba(220,140,255,0.55)" },
    bgTop: "#0a0320", bgBottom: "#2a0b49",
    whiteKey: ["#fbf7ff", "#c9b8f2"], whiteKeyEdge: "rgba(60,20,120,0.45)",
    blackKey: ["#2a1850", "#0a0420"],
    lane: "rgba(190,150,255,0.07)",
    line: ["#38d6ff", "#ff6fd8", "#9b7bff"],
    lit: [255, 120, 220],
    keyLitWhite: ["#ffd3f4", "#ff62d6"],
    keyLitBlack: ["#ff9de6", "#8a2bd9"],
    noteLook(n) {
      const t = (n.pitch - 21) / 87; // grave -> cyan, aigu -> rose
      const hue = 190 + t * 150;
      return { stroke: `hsl(${hue} 100% ${72 + n.vel * 8}%)`, glow: hslToRgb(hue, 1, 0.62), fillTop: `hsl(${hue} 100% 78%)`, fillBot: `hsl(${hue + 28} 95% 58%)`, filled: true };
    },
    spark: { kind: "star", count: (v) => 4 + Math.round(v * 7), life: 1.3, color: (r) => `hsl(${170 + r * 170} 100% ${78 + r * 12}%)` },
    ring: true, ornament: "stars"
  }
};

export function hslToRgb(h, s, l) {
  h = ((h % 360) + 360) % 360 / 360;
  const f = (n) => { const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l); return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}
