// Rend quelques images PNG avec @napi-rs/canvas pour contrôler le visuel sans lancer l'app.
import fs from "node:fs";
import path from "node:path";
import { createCanvas, GlobalFonts } from "@napi-rs/canvas";
import { drawFrame } from "../src/core/render.js";

const fdir = (p) => path.resolve("node_modules/@fontsource", p, "files");
const reg = (file, family) => { try { return GlobalFonts.registerFromPath(file, family); } catch (e) { console.log("font KO", family, e.message); return null; } };
reg(path.join(fdir("cinzel"), "cinzel-latin-600-normal.woff2"), "Cinzel");
reg(path.join(fdir("pinyon-script"), "pinyon-script-latin-400-normal.woff2"), "Pinyon Script");
reg(path.join(fdir("cormorant-garamond"), "cormorant-garamond-latin-600-normal.woff2"), "Cormorant Garamond");
console.log("polices:", GlobalFonts.families.map((f) => f.family).filter((f) => /Cinzel|Pinyon|Cormorant/.test(f)).join(", "));

const [, , notesFile, theme = "neon", ratio = "9:16", outDir = "/home/claude/lab/frames", ...times] = process.argv;
const notes = JSON.parse(fs.readFileSync(notesFile));
const [W, H] = ratio === "9:16" ? [1080, 1920] : [1920, 1080];
fs.mkdirSync(outDir, { recursive: true });
const project = {
  notes, theme, fall: 3.2,
  title: "F. Chopin", subtitle: "Nocturne Op. 9 No. 2",
  caption: "Head over to YouTube for the full performance", credit: "youtube.com/yourchannel"
};
const cache = { createCanvas };
const canvas = createCanvas(W, H);
const ctx = canvas.getContext("2d");
for (const t of times.map(Number)) {
  const t0 = performance.now();
  drawFrame(ctx, W, H, t, project, cache);
  const f = path.join(outDir, `${theme}-${ratio.replace(":", "x")}-${t}.png`);
  fs.writeFileSync(f, canvas.toBuffer("image/png"));
  console.log(f, `${(performance.now() - t0).toFixed(0)} ms`);
}
