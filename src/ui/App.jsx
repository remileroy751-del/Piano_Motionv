import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Check, Download, FileUp, FolderOpen, Pause, Play, RotateCcw, Save, X } from "lucide-react";
import { drawFrame } from "../core/render.js";
import { THEMES } from "../core/themes.js";
import { Player } from "../core/player.js";
import { writeMidi, parseMidi } from "../core/midi.js";
import {
  analyze, demoNotes, exportVideo, getApi, loadFonts, loadFromFileWeb, loadFromPath,
  makeCanvas, notesFromModel, videoSize
} from "../core/pipeline.js";

const player = new Player();
const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const cleanName = (n) => n.replace(/\.[^.]+$/, "").replace(/[_]+/g, " ").trim();

function Segmented({ value, onChange, options }) {
  return (
    <div className="seg" role="group">
      {options.map(([v, label]) => (
        <button key={v} type="button" className={value === v ? "on" : ""} aria-pressed={value === v} onClick={() => onChange(v)}>{label}</button>
      ))}
    </div>
  );
}
function Slider({ label, value, min, max, step = 1, onChange, suffix = "" }) {
  return (
    <label className="field">
      <span className="flabel">{label}<b>{value}{suffix}</b></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}
function Text({ label, value, onChange, placeholder }) {
  return (
    <label className="field">
      <span className="flabel">{label}</span>
      <input type="text" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

function ThemeThumb({ themeId, selected, onSelect, notes, base, fontsKey, ratio }) {
  const ref = useRef(null);
  const [W, H] = ratio === "9:16" ? [162, 288] : [288, 162];
  useEffect(() => {
    const c = ref.current; if (!c) return;
    const ctx = c.getContext("2d", { alpha: false });
    const cache = { createCanvas: makeCanvas };
    const t = notes.length ? notes[Math.min(notes.length - 1, Math.floor(notes.length * 0.35))].start + 1.2 : 3;
    drawFrame(ctx, W, H, t, { ...base, notes, theme: themeId, fontsKey, fall: 3.2 }, cache);
  }, [themeId, notes, base, fontsKey, W, H]);
  const th = THEMES[themeId];
  return (
    <button type="button" className={`themeCard ${selected ? "on" : ""}`} aria-pressed={selected} onClick={() => onSelect(themeId)}>
      <canvas ref={ref} width={W} height={H} />
      <span className="themeName">{th.label}</span>
      <span className="themeTag">{th.tagline}</span>
    </button>
  );
}

export default function App() {
  const api = getApi();
  const desktop = !!api;

  // ---------- projet
  const [audio, setAudio] = useState(null);
  const [model, setModel] = useState(null);
  const [backend, setBackend] = useState("");
  const [analysis, setAnalysis] = useState({ state: "idle", p: 0 });
  const [params, setParams] = useState({ sens: 55, minLen: 7, harmonics: true });
  const deferred = useDeferredValue(params);
  const [customNotes, setCustomNotes] = useState(null);
  const [theme, setTheme] = useState("neon");
  const [ratio, setRatio] = useState("9:16");
  const [fall, setFall] = useState(3.2);
  const [rangeMode, setRangeMode] = useState("auto");
  const [texts, setTexts] = useState({ title: "", subtitle: "", caption: "Version complète sur YouTube", credit: "" });
  const [quality, setQuality] = useState("1080p");
  const [fps, setFps] = useState(30);
  const [exStart, setExStart] = useState(0);
  const [exLen, setExLen] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [fontsKey, setFontsKey] = useState("");
  const [msg, setMsg] = useState({ kind: "info", text: "Choisissez une musique pour commencer." });
  const [exp, setExp] = useState(null);
  const [dragging, setDragging] = useState(false);

  const runId = useRef(0);
  const cancelRef = useRef(false);

  useEffect(() => { loadFonts().then(() => setFontsKey("ok")); }, []);

  const notes = useMemo(() => {
    if (customNotes) return customNotes;
    if (!model) return [];
    return notesFromModel(model, deferred);
  }, [customNotes, model, deferred]);

  const duration = audio ? audio.duration : 0;
  const stageNotes = notes.length ? notes : demoNotes();
  const length = exLen > 0 ? Math.min(exLen, Math.max(0.5, duration - exStart)) : Math.max(0, duration - exStart);

  const project = useMemo(
    () => ({ notes: stageNotes, theme, fall, rangeMode, ...texts, fontsKey }),
    [stageNotes, theme, fall, rangeMode, texts, fontsKey]
  );
  const projectRef = useRef(project); projectRef.current = project;

  // ---------- chargement + analyse
  const openLoaded = useCallback(async (loader) => {
    const id = ++runId.current;
    player.pause(); setPlaying(false); setTime(0);
    setModel(null); setCustomNotes(null); setExp(null);
    setAnalysis({ state: "decoding", p: 0 });
    setMsg({ kind: "info", text: "Décodage du fichier audio…" });
    try {
      const a = await loader();
      if (id !== runId.current) return;
      player.setBuffer(a.buffer);
      setAudio(a);
      setExStart(0); setExLen(0);
      setTexts((t) => ({ ...t, title: t.title || cleanName(a.name) }));
      setAnalysis({ state: "running", p: 0 });
      setMsg({ kind: "info", text: "Analyse du morceau : détection des notes jouées…" });
      const t0 = performance.now();
      const { out, backend: be } = await analyze(a.samples, (p) => { if (id === runId.current) setAnalysis({ state: "running", p }); });
      if (id !== runId.current) return;
      setModel(out); setBackend(be);
      setAnalysis({ state: "done", p: 1, sec: (performance.now() - t0) / 1000 });
      setMsg({ kind: "ok", text: "Analyse terminée. Vérifiez l'aperçu, puis créez la vidéo." });
    } catch (e) {
      if (id !== runId.current) return;
      setAnalysis({ state: "error", p: 0, msg: e.message });
      setMsg({ kind: "err", text: e.message });
    }
  }, []);

  const pick = useCallback(async () => {
    if (desktop) {
      const p = await api.pickAudio();
      if (p) openLoaded(() => loadFromPath(p));
    } else document.getElementById("webfile").click();
  }, [api, desktop, openLoaded]);

  const onDrop = useCallback((e) => {
    e.preventDefault(); setDragging(false);
    const f = e.dataTransfer.files && e.dataTransfer.files[0];
    if (!f) return;
    if (desktop) { const p = api.pathForFile(f); if (p) openLoaded(() => loadFromPath(p)); }
    else openLoaded(() => loadFromFileWeb(f));
  }, [api, desktop, openLoaded]);

  // ---------- MIDI
  const saveMidi = async () => {
    if (!notes.length) return;
    const bytes = writeMidi(notes, audio ? cleanName(audio.name) : "PianoMotion");
    if (desktop) {
      const p = await api.saveMidi({ name: audio ? cleanName(audio.name) : "musique", bytes });
      if (p) setMsg({ kind: "ok", text: `MIDI enregistré : ${p}` });
    } else {
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([bytes], { type: "audio/midi" })); a.download = "musique.mid"; a.click();
    }
  };
  const importMidi = async () => {
    try {
      let r;
      if (desktop) r = await api.openMidi();
      else return;
      if (!r) return;
      const parsed = parseMidi(r.bytes);
      if (!parsed.length) throw new Error("Ce MIDI ne contient aucune note.");
      setCustomNotes(parsed);
      setMsg({ kind: "ok", text: `${parsed.length} notes importées depuis ${r.name}. Elles remplacent l'analyse audio.` });
    } catch (e) { setMsg({ kind: "err", text: e.message }); }
  };

  // ---------- lecture
  const togglePlay = async () => {
    if (!audio) return;
    if (player.playing) { player.pause(); setPlaying(false); return; }
    const end = exLen > 0 ? exStart + length : duration;
    if (player.time < exStart || player.time >= end - 0.05) player.offset = exStart;
    await player.play(player.offset);
    setPlaying(true);
  };
  const seek = (t) => { player.seek(t); setTime(t); };

  // ---------- aperçu
  const stageRef = useRef(null);
  const previewCache = useRef({ createCanvas: makeCanvas });
  const [PW, PH] = ratio === "9:16" ? [540, 960] : [960, 540];
  const paint = useCallback((t) => {
    const c = stageRef.current; if (!c) return;
    drawFrame(c.getContext("2d", { alpha: false }), PW, PH, t, projectRef.current, previewCache.current);
  }, [PW, PH]);

  useEffect(() => { previewCache.current = { createCanvas: makeCanvas }; }, [ratio]);
  useEffect(() => { if (!playing) paint(audio ? time : stageNotes[Math.floor(stageNotes.length * 0.4)].start + 1); }, [project, ratio, time, playing, audio, paint]); // eslint-disable-line

  useEffect(() => {
    if (!playing) return;
    let raf, lastUi = 0;
    const loop = (now) => {
      const t = player.time;
      paint(t);
      if (now - lastUi > 66) { lastUi = now; setTime(t); }
      const end = exLen > 0 ? exStart + length : duration;
      if (!player.playing || t >= end - 0.02) { player.pause(); setPlaying(false); setTime(Math.min(t, end)); return; }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing, paint, exStart, exLen, length, duration]);

  // ---------- mini-carte
  const mapRef = useRef(null);
  useEffect(() => {
    const c = mapRef.current; if (!c) return;
    const ctx = c.getContext("2d"), W = c.width, H = c.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "#1b1915"; ctx.fillRect(0, 0, W, H);
    if (!duration) return;
    if (exLen > 0 || exStart > 0) { ctx.fillStyle = "rgba(255,138,42,0.13)"; ctx.fillRect((exStart / duration) * W, 0, (length / duration) * W, H); }
    ctx.fillStyle = "rgba(241,234,219,0.85)";
    for (const n of notes) ctx.fillRect((n.start / duration) * W, H - ((n.pitch - 21) / 87) * (H - 6) - 4, Math.max(1.5, (n.dur / duration) * W), 2);
    ctx.fillStyle = "#ff8a2a"; ctx.fillRect((time / duration) * W - 1, 0, 2, H);
  }, [notes, time, duration, exStart, exLen, length]);
  const onMapClick = (e) => { if (!duration) return; const r = e.currentTarget.getBoundingClientRect(); seek(((e.clientX - r.left) / r.width) * duration); };

  // ---------- export
  const startExport = async () => {
    if (!desktop || !audio || !notes.length) return;
    if (player.playing) { player.pause(); setPlaying(false); }
    const outPath = await api.chooseVideoPath(`${cleanName(audio.name)}-${ratio.replace(":", "x")}`);
    if (!outPath) return;
    const [W, H] = videoSize(ratio, quality);
    cancelRef.current = false;
    setExp({ state: "running", frame: 0, total: Math.ceil(length * fps), elapsed: 0 });
    try {
      const r = await exportVideo(
        { project: { ...projectRef.current, notes }, W, H, fps, audioPath: audio.path, start: exStart, length, outPath },
        (p) => setExp({ state: "running", ...p }),
        () => cancelRef.current
      );
      setExp({ state: "done", path: r.path, size: r.size });
    } catch (e) {
      if (e.message === "__cancelled__") { setExp(null); setMsg({ kind: "info", text: "Export annulé." }); }
      else setExp({ state: "error", msg: e.message });
    }
  };

  const busy = analysis.state === "decoding" || analysis.state === "running";
  const [VW, VH] = videoSize(ratio, quality);
  const thumbBase = useMemo(() => texts, [texts]);
  const thumbNotes = stageNotes;

  return (
    <div className="shell" onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onDrop}>
      <aside className="side">
        <header className="brand"><h1>PianoMotion</h1><span>Studio</span></header>

        <section className="step">
          <h2><i>1</i>Musique</h2>
          <button type="button" className="drop" onClick={pick}>
            <FolderOpen size={22} />
            <b>{audio ? audio.name : "Choisir une musique"}</b>
            <small>{audio ? `${fmt(audio.duration)}` : "MP3, WAV, AAC, M4A, OGG, FLAC… ou glissez le fichier ici"}</small>
          </button>
          <input id="webfile" type="file" accept="audio/*" hidden onChange={(e) => e.target.files[0] && openLoaded(() => loadFromFileWeb(e.target.files[0]))} />

          {analysis.state !== "idle" && (
            <div className="analysis" role="status">
              {busy && (<>
                <div className="bar"><i style={{ width: `${Math.round((analysis.state === "decoding" ? 0.03 : analysis.p) * 100)}%` }} /></div>
                <span>{analysis.state === "decoding" ? "Décodage…" : `Détection des notes… ${Math.round(analysis.p * 100)} %`}</span>
              </>)}
              {analysis.state === "done" && <span><Check size={14} /> {notes.length.toLocaleString("fr-FR")} notes détectées en {Math.round(analysis.sec)} s <em>({backend === "webgl" ? "GPU" : "processeur"})</em></span>}
              {analysis.state === "error" && <span className="bad">Échec de l'analyse : {analysis.msg}</span>}
            </div>
          )}

          <div className={`group ${model ? "" : "off"}`}>
            <Slider label="Sensibilité" value={params.sens} min={0} max={100} onChange={(v) => setParams((p) => ({ ...p, sens: v }))} suffix=" %" />
            <Slider label="Durée minimale d'une note" value={params.minLen} min={3} max={20} onChange={(v) => setParams((p) => ({ ...p, minLen: v }))} suffix=" im." />
            <label className="check"><input type="checkbox" checked={params.harmonics} onChange={(e) => setParams((p) => ({ ...p, harmonics: e.target.checked }))} /> Supprimer les fausses notes d'harmoniques</label>
          </div>
          <div className="row">
            <button type="button" className="ghost" onClick={saveMidi} disabled={!notes.length}><Save size={15} /> Enregistrer le MIDI</button>
            <button type="button" className="ghost" onClick={importMidi} disabled={!desktop}><FileUp size={15} /> Importer un MIDI</button>
          </div>
          {customNotes && model && <button type="button" className="link" onClick={() => setCustomNotes(null)}><RotateCcw size={13} /> Revenir à l'analyse audio</button>}
        </section>

        <section className="step">
          <h2><i>2</i>Apparence</h2>
          <div className="themes">
            {Object.keys(THEMES).map((id) => (
              <ThemeThumb key={id} themeId={id} selected={theme === id} onSelect={setTheme} notes={thumbNotes} base={thumbBase} fontsKey={fontsKey} ratio={ratio} />
            ))}
          </div>
          <Text label="Titre" value={texts.title} onChange={(v) => setTexts({ ...texts, title: v })} placeholder="F. Chopin" />
          <Text label="Sous-titre" value={texts.subtitle} onChange={(v) => setTexts({ ...texts, subtitle: v })} placeholder="Nocturne Op. 9 No. 2" />
          <Text label="Phrase d'accroche" value={texts.caption} onChange={(v) => setTexts({ ...texts, caption: v })} placeholder="Version complète sur YouTube" />
          <Text label="Signature en bas" value={texts.credit} onChange={(v) => setTexts({ ...texts, credit: v })} placeholder="youtube.com/votrechaîne" />
          <div className="field"><span className="flabel">Format</span>
            <Segmented value={ratio} onChange={setRatio} options={[["9:16", "Vertical 9:16"], ["16:9", "Paysage 16:9"]]} />
          </div>
          <div className="field"><span className="flabel">Clavier</span>
            <Segmented value={rangeMode} onChange={setRangeMode} options={[["auto", "Adapté au morceau"], ["full", "88 touches"]]} />
          </div>
          <Slider label="Temps de chute des notes" value={fall} min={1.5} max={6} step={0.1} onChange={setFall} suffix=" s" />
        </section>

        <section className="step">
          <h2><i>3</i>Exporter</h2>
          <div className="field"><span className="flabel">Durée de l'extrait</span>
            <Segmented value={exLen} onChange={setExLen} options={[[15, "15 s"], [30, "30 s"], [60, "60 s"], [0, "Tout"]]} />
          </div>
          <label className="field">
            <span className="flabel">Début de l'extrait<b>{fmt(exStart)}</b></span>
            <input type="range" min={0} max={Math.max(0, Math.floor(duration))} value={exStart} onChange={(e) => setExStart(Number(e.target.value))} disabled={!duration} />
          </label>
          <button type="button" className="link" disabled={!duration} onClick={() => setExStart(Math.floor(time))}>Commencer à la position de lecture ({fmt(time)})</button>
          <div className="row2">
            <label className="field"><span className="flabel">Qualité</span>
              <select value={quality} onChange={(e) => setQuality(e.target.value)}><option>720p</option><option>1080p</option><option>1440p</option></select>
            </label>
            <label className="field"><span className="flabel">Images / s</span>
              <select value={fps} onChange={(e) => setFps(Number(e.target.value))}><option value={30}>30</option><option value={60}>60</option></select>
            </label>
          </div>
          <p className="hint">Sortie MP4 H.264 + AAC, {VW}×{VH}, {fps} i/s, {fmt(length)} de vidéo.</p>
          <button type="button" className="cta" onClick={startExport} disabled={!desktop || !audio || !notes.length || busy}>
            <Download size={18} /> Créer la vidéo MP4
          </button>
          {!desktop && <p className="hint">L'export est disponible dans l'application Windows.</p>}
        </section>
      </aside>

      <main className="stage">
        <div className="previewWrap">
          <div className={`frame ${ratio === "9:16" ? "tall" : "wide"}`}>
            <canvas ref={stageRef} width={PW} height={PH} />
          </div>
        </div>
        <div className="transport">
          <button type="button" className="play" onClick={togglePlay} disabled={!audio} aria-label={playing ? "Pause" : "Lecture"}>
            {playing ? <Pause size={20} /> : <Play size={20} fill="currentColor" />}
          </button>
          <span className="clock">{fmt(time)} <em>/ {fmt(duration)}</em></span>
          <input className="seek" type="range" min={0} max={Math.max(0.01, duration)} step={0.01} value={time} onChange={(e) => seek(Number(e.target.value))} disabled={!audio} aria-label="Position" />
        </div>
        <canvas ref={mapRef} className="map" width={1200} height={64} onClick={onMapClick} aria-label="Carte des notes" />
        <p className={`status ${msg.kind}`} role="status">{msg.text}</p>
      </main>

      {dragging && <div className="dropVeil">Déposez la musique ici</div>}

      {exp && (
        <div className="modal" role="dialog" aria-modal="true">
          <div className="card">
            {exp.state === "running" && (<>
              <h3>Création de la vidéo…</h3>
              <div className="bar big"><i style={{ width: `${(exp.frame / exp.total) * 100}%` }} /></div>
              <p>{Math.round((exp.frame / exp.total) * 100)} % · image {exp.frame} sur {exp.total}</p>
              <p className="hint">{exp.frame > 8 ? `Temps restant estimé : ${fmt(((exp.total - exp.frame) * exp.elapsed) / exp.frame)}` : "Estimation en cours…"} — gardez la fenêtre ouverte.</p>
              <button type="button" className="ghost" onClick={() => { cancelRef.current = true; }}><X size={15} /> Annuler</button>
            </>)}
            {exp.state === "done" && (<>
              <h3><Check size={20} /> Vidéo prête</h3>
              <p className="path">{exp.path}</p>
              <p className="hint">{(exp.size / 1048576).toFixed(1)} Mo — prête à être publiée.</p>
              <div className="row">
                <button type="button" className="cta" onClick={() => api.reveal(exp.path)}>Afficher dans le dossier</button>
                <button type="button" className="ghost" onClick={() => setExp(null)}>Fermer</button>
              </div>
            </>)}
            {exp.state === "error" && (<>
              <h3>L'export a échoué</h3>
              <p className="bad">{exp.msg}</p>
              <button type="button" className="ghost" onClick={() => setExp(null)}>Fermer</button>
            </>)}
          </div>
        </div>
      )}
    </div>
  );
}
