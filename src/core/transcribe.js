// Transcription audio -> notes (polyphonique) avec Basic Pitch (Spotify).
import * as tf from "@tensorflow/tfjs";
import { BasicPitch, outputToNotesPoly, noteFramesToTime } from "@spotify/basic-pitch";

export const ANALYSIS_RATE = 22050;

export async function pickBackend() {
  // WebGL (GPU) si possible, sinon CPU.
  try {
    if (await tf.setBackend("webgl")) { await tf.ready(); return "webgl"; }
  } catch { /* ignore */ }
  await tf.setBackend("cpu");
  await tf.ready();
  return "cpu";
}

// samples : Float32Array mono 22050 Hz
// Le modèle rappelle onComplete une fois par fenêtre (~2 s) : il faut accumuler.
export async function runModel(samples, modelUrl, onProgress) {
  const bp = new BasicPitch(modelUrl);
  const out = { frames: [], onsets: [], contours: [] };
  await bp.evaluateModel(
    samples,
    (frames, onsets, contours) => {
      for (const r of frames) out.frames.push(r);
      for (const r of onsets) out.onsets.push(r);
      for (const r of contours) out.contours.push(r);
    },
    (p) => onProgress && onProgress(p)
  );
  if (!out.frames.length) throw new Error("Le modèle n'a produit aucun résultat.");
  return out;
}

// Seuils ajustables sans relancer le modèle.
export function extractNotes(out, { onset = 0.5, frame = 0.3, minLen = 7 } = {}) {
  const ev = outputToNotesPoly(out.frames, out.onsets, onset, frame, minLen, true, null, null, true);
  return noteFramesToTime(ev)
    .filter((n) => n.pitchMidi >= 21 && n.pitchMidi <= 108)
    .map((n) => ({
      start: n.startTimeSeconds,
      dur: Math.max(0.05, n.durationSeconds),
      pitch: n.pitchMidi,
      vel: Math.max(0.15, Math.min(1, n.amplitude))
    }))
    .sort((a, b) => a.start - b.start || a.pitch - b.pitch);
}

// Nettoyage musical des notes détectées :
//  1) fusionne les re-déclenchements parasites d'une même note,
//  2) supprime les harmoniques (octave, quinte...) qui démarrent en même temps
//     qu'une note plus grave nettement plus forte,
//  3) supprime les notes trop faibles pour être fiables.
const HARMONIC_INTERVALS = [12, 19, 24, 28, 31, 34, 36];

export function cleanNotes(input, { harmonic = 0.85, minVel = 0.18, mergeGap = 0.09 } = {}) {
  const sorted = input.map((n) => ({ ...n })).sort((a, b) => a.start - b.start || a.pitch - b.pitch);

  // 1) fusion des notes identiques quasi contiguës
  const lastByPitch = new Map();
  const merged = [];
  for (const n of sorted) {
    const prev = lastByPitch.get(n.pitch);
    if (prev && n.start <= prev.start + prev.dur + mergeGap && n.vel < prev.vel * 1.5) {
      prev.dur = Math.max(prev.dur, n.start + n.dur - prev.start);
      prev.vel = Math.max(prev.vel, n.vel);
    } else {
      merged.push(n);
      lastByPitch.set(n.pitch, n);
    }
  }

  // 2) harmoniques
  const keep = merged.filter((n) => {
    if (n.vel < minVel) return false;
    for (const c of merged) {
      if (c === n || c.start > n.start + 0.12) continue;
      if (!HARMONIC_INTERVALS.includes(n.pitch - c.pitch)) continue;
      const sounding = c.start + c.dur >= n.start;
      const simultaneous = Math.abs(c.start - n.start) <= 0.12;
      if (sounding && simultaneous && n.vel < c.vel * harmonic) return false;
    }
    return true;
  });
  return keep;
}
