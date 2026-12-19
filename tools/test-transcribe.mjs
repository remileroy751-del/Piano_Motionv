// Test de bout en bout du moteur : fichier audio -> ffmpeg -> Basic Pitch -> notes -> MIDI
import { spawnSync, execFileSync } from "node:child_process";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import ffmpegPath from "ffmpeg-static";
import { runModel, extractNotes, pickBackend } from "../src/core/transcribe.js";
import { writeMidi, parseMidi } from "../src/core/midi.js";

const [, , audio, truthFile] = process.argv;
const raw = spawnSync(ffmpegPath, ["-v", "error", "-i", audio, "-vn", "-ac", "1", "-ar", "22050", "-f", "f32le", "-"], { maxBuffer: 1 << 30 });
if (raw.status !== 0) throw new Error("ffmpeg: " + raw.stderr);
const samples = new Float32Array(raw.stdout.buffer, raw.stdout.byteOffset, raw.stdout.length / 4);
console.log("échantillons décodés :", samples.length, "=", (samples.length / 22050).toFixed(2), "s");

const modelDir = path.resolve("public/basic-pitch-model");
const srv = http.createServer((q, r) => { const f = path.join(modelDir, q.url.split("?")[0]); fs.existsSync(f) ? r.end(fs.readFileSync(f)) : (r.statusCode = 404, r.end()); });
await new Promise((ok) => srv.listen(0, ok));
const url = `http://127.0.0.1:${srv.address().port}/model.json`;
console.log("backend :", await pickBackend());
const t0 = Date.now();
const out = await runModel(samples, url, (p) => process.stdout.write(`\r  analyse ${(p * 100).toFixed(0)}%`));
console.log(`\nmodèle exécuté en ${((Date.now() - t0) / 1000).toFixed(1)} s`);
const notes = extractNotes(out);
console.log("notes détectées :", notes.length);

const truth = JSON.parse(fs.readFileSync(truthFile));
let tp = 0; const used = new Set();
for (const n of notes) {
  const i = truth.findIndex((t, k) => !used.has(k) && t.pitch === n.pitch && Math.abs(t.start - n.start) < 0.08);
  if (i >= 0) { used.add(i); tp++; }
}
const prec = tp / notes.length, rec = tp / truth.length;
console.log(`TP=${tp} précision=${prec.toFixed(2)} rappel=${rec.toFixed(2)} F1=${(2 * prec * rec / (prec + rec)).toFixed(2)}`);

const mid = writeMidi(notes);
const back = parseMidi(mid);
console.log("MIDI aller-retour :", back.length === notes.length ? "OK" : "ÉCHEC", back.length, "notes,", mid.length, "octets");
fs.writeFileSync("/home/claude/lab/out.mid", mid);
srv.close();
process.exit(0);
