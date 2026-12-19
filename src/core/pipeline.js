// Chaîne complète : fichier -> audio décodé -> notes -> vidéo MP4.
import { runModel, extractNotes, cleanNotes, pickBackend } from "./transcribe.js";
import { drawFrame } from "./render.js";
import { getAudioContext } from "./player.js";

export const getApi = () => (typeof window !== "undefined" ? window.pianoMotion : null);
export const modelUrl = () => new URL("basic-pitch-model/model.json", document.baseURI).href;
export const makeCanvas = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };

const copyBuf = (u8) => u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);

// -- Chargement (application Windows : ffmpeg décode tous les formats, dont AAC brut)
export async function loadFromPath(path) {
  const api = getApi();
  const r = await api.prepareAudio(path);
  const i16 = new Int16Array(copyBuf(r.pcm));
  const frames = i16.length / 2;
  const buffer = getAudioContext().createBuffer(2, frames, 44100);
  const L = buffer.getChannelData(0), R = buffer.getChannelData(1);
  for (let i = 0; i < frames; i++) { L[i] = i16[2 * i] / 32768; R[i] = i16[2 * i + 1] / 32768; }
  return { name: r.name, path: r.path, duration: r.duration, buffer, samples: new Float32Array(copyBuf(r.samples)) };
}

// -- Chargement (navigateur, mode développement uniquement)
export async function loadFromFileWeb(file) {
  const ctx = getAudioContext();
  const buffer = await ctx.decodeAudioData(await file.arrayBuffer());
  const off = new OfflineAudioContext(1, Math.ceil(buffer.duration * 22050), 22050);
  const s = off.createBufferSource(); s.buffer = buffer; s.connect(off.destination); s.start();
  const mono = (await off.startRendering()).getChannelData(0);
  return { name: file.name, path: null, duration: buffer.duration, buffer, samples: mono };
}

export async function analyze(samples, onProgress) {
  const backend = await pickBackend();
  const out = await runModel(samples, modelUrl(), onProgress);
  return { out, backend };
}

export function notesFromModel(out, { sens = 55, minLen = 7, harmonics = true } = {}) {
  const onset = 0.8 - (sens / 100) * 0.55;
  const raw = extractNotes(out, { onset, frame: onset * 0.6, minLen });
  return harmonics ? cleanNotes(raw) : cleanNotes(raw, { harmonic: 0, minVel: 0.12 });
}

export function videoSize(ratio, quality) {
  const short = { "720p": 720, "1080p": 1080, "1440p": 1440 }[quality] || 1080;
  const long = Math.round((short * 16) / 9 / 2) * 2;
  return ratio === "9:16" ? [short, long] : [long, short];
}

export async function loadFonts() {
  const faces = ['600 40px "Cinzel"', '400 40px "Pinyon Script"', '600 40px "Cormorant Garamond"', 'italic 500 40px "Cormorant Garamond"', '500 40px "Cormorant Garamond"'];
  try { await Promise.all(faces.map((f) => document.fonts.load(f, "AaÉé"))); await document.fonts.ready; } catch { /* ignore */ }
}

// -- Export MP4 hors-ligne, image par image
export async function exportVideo({ project, W, H, fps, audioPath, start, length, outPath, crf = 18 }, onProgress, shouldCancel) {
  const api = getApi();
  const canvas = makeCanvas(W, H);
  const ctx = canvas.getContext("2d", { alpha: false });
  const cache = { createCanvas: makeCanvas };
  const total = Math.max(1, Math.ceil(length * fps));
  await api.exportStart({ fps, audioPath, audioStart: start, audioLength: length, outPath, crf });
  const t0 = performance.now();
  let pending = Promise.resolve();
  try {
    for (let i = 0; i < total; i++) {
      if (shouldCancel && shouldCancel()) throw new Error("__cancelled__");
      drawFrame(ctx, W, H, start + i / fps, project, cache);
      const blob = await new Promise((res) => canvas.toBlob(res, "image/jpeg", 0.93));
      const bytes = new Uint8Array(await blob.arrayBuffer());
      await pending;
      pending = api.exportFrame(bytes);
      if (onProgress && (i % 4 === 0 || i === total - 1)) onProgress({ frame: i + 1, total, elapsed: (performance.now() - t0) / 1000 });
    }
    await pending;
  } catch (e) {
    await api.exportCancel(outPath);
    throw e;
  }
  return api.exportFinish(outPath);
}

export function demoNotes() {
  const out = [];
  const scale = [0, 2, 4, 5, 7, 9, 11];
  for (let i = 0; i < 60; i++) {
    const oct = 3 + ((i * 7) % 3), deg = (i * 5 + (i >> 2)) % 7;
    out.push({ start: 0.15 + i * 0.22 + (i % 3) * 0.04, dur: 0.25 + ((i * 37) % 9) * 0.12, pitch: 12 * oct + 12 + scale[deg], vel: 0.55 + ((i * 13) % 5) * 0.1 });
  }
  return out;
}
