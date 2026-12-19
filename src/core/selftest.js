// Diagnostic automatique (utilisé par les tests et pour le support) :
// PM_SELFTEST=<audio> PM_SELFTEST_OUT=<mp4> npm start
import { loadFromPath, analyze, notesFromModel, exportVideo, loadFonts, videoSize } from "./pipeline.js";
import { writeMidi, parseMidi } from "./midi.js";

const log = (m) => console.log("[selftest] " + m);

export async function runSelfTest(audioPath, outPath, seconds = 4) {
  const res = {};
  await loadFonts();
  let t = performance.now();
  const a = await loadFromPath(audioPath);
  res.decodeSec = +((performance.now() - t) / 1000).toFixed(2);
  res.duration = +a.duration.toFixed(2);
  log(`audio décodé : ${res.duration}s en ${res.decodeSec}s`);

  t = performance.now();
  let last = -1;
  const { out, backend } = await analyze(a.samples, (p) => { const q = Math.floor(p * 10); if (q !== last) { last = q; log(`analyse ${q * 10}%`); } });
  res.backend = backend;
  res.analysisSec = +((performance.now() - t) / 1000).toFixed(1);
  const notes = notesFromModel(out);
  res.notes = notes.length;
  log(`${notes.length} notes (${backend}) en ${res.analysisSec}s`);

  const back = parseMidi(writeMidi(notes));
  res.midiOk = back.length === notes.length;

  if (outPath) {
    const [W, H] = videoSize("9:16", "1080p");
    const project = { notes, theme: "neon", fall: 3.2, title: "Test", subtitle: "PianoMotion", caption: "Auto-test", credit: "selftest", fontsKey: "x" };
    t = performance.now();
    const fps = 30;
    const len = Math.min(seconds, a.duration);
    const r = await exportVideo({ project, W, H, fps, audioPath: a.path, start: 0, length: len, outPath }, (p) => { if (p.frame % 30 === 0) log(`export ${p.frame}/${p.total}`); });
    res.exportSec = +((performance.now() - t) / 1000).toFixed(1);
    res.exportFps = +((len * fps) / res.exportSec).toFixed(1);
    res.size = r.size;
    res.exportOk = r.size > 1000;
  }
  return res;
}
