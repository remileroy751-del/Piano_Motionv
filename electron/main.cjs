const { app, BrowserWindow, dialog, ipcMain, protocol, net, shell } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const { pathToFileURL } = require("node:url");
const { spawn } = require("node:child_process");

// --------------------------------------------------------------- ffmpeg
function ffmpegBinary() {
  let p = require("ffmpeg-static");
  if (!p) throw new Error("ffmpeg introuvable (ffmpeg-static).");
  // En version installée, le binaire est « déballé » hors de l'archive asar.
  p = p.replace("app.asar" + path.sep, "app.asar.unpacked" + path.sep);
  return p;
}

function tail(s, n = 600) { s = String(s || "").trim(); return s.length > n ? "…" + s.slice(-n) : s; }

// Exécute ffmpeg et renvoie stdout (Buffer). Rejette avec un message lisible.
function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    let bin;
    try { bin = ffmpegBinary(); } catch (e) { return reject(e); }
    const p = spawn(bin, args, { windowsHide: true });
    const out = [];
    let err = "";
    p.stdout.on("data", (d) => out.push(d));
    p.stderr.on("data", (d) => { err += d.toString(); if (err.length > 20000) err = err.slice(-10000); });
    p.on("error", (e) => reject(new Error("Impossible de lancer ffmpeg : " + e.message)));
    p.on("close", (code) => {
      if (code === 0) resolve(Buffer.concat(out));
      else reject(new Error("Lecture du fichier audio impossible (ffmpeg code " + code + ") : " + tail(err)));
    });
  });
}

// --------------------------------------------------------------- fenêtre
const DIST = path.join(__dirname, "..", "dist");
protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } }
]);

let win = null;
function createWindow() {
  win = new BrowserWindow({
    width: 1480,
    height: 940,
    minWidth: 1100,
    minHeight: 720,
    backgroundColor: "#12110f",
    title: "PianoMotion Studio",
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      autoplayPolicy: "no-user-gesture-required",
      preload: path.join(__dirname, "preload.cjs")
    }
  });
  win.removeMenu();
  if (app.isPackaged || process.env.PM_USE_DIST) win.loadURL("app://localhost/index.html");
  else win.loadURL("http://127.0.0.1:5173");
  return win;
}

function registerAppProtocol() {
  protocol.handle("app", (request) => {
    const url = new URL(request.url);
    let rel = decodeURIComponent(url.pathname);
    if (rel === "/" || rel === "") rel = "/index.html";
    const file = path.normalize(path.join(DIST, rel));
    if (!file.startsWith(DIST)) return new Response("Interdit", { status: 403 });
    return net.fetch(pathToFileURL(file).toString());
  });
}

// --------------------------------------------------------------- audio
const AUDIO_EXT = ["mp3", "wav", "ogg", "oga", "m4a", "aac", "flac", "opus", "wma", "aiff", "aif", "mp4", "mov", "mkv", "webm"];

ipcMain.handle("audio:pick", async () => {
  const r = await dialog.showOpenDialog(win, {
    title: "Choisir une musique",
    properties: ["openFile"],
    filters: [
      { name: "Audio et vidéo", extensions: AUDIO_EXT },
      { name: "Tous les fichiers", extensions: ["*"] }
    ]
  });
  return r.canceled ? null : r.filePaths[0];
});

ipcMain.handle("audio:prepare", async (_e, filePath) => {
  if (!filePath || !fs.existsSync(filePath)) throw new Error("Fichier introuvable : " + filePath);
  const base = ["-v", "error", "-nostdin", "-i", filePath, "-vn"];
  // 1) lecture : stéréo 44,1 kHz 16 bits ; 2) analyse : mono 22,05 kHz flottant (exigé par le modèle)
  const [play, ana] = await Promise.all([
    runFfmpeg([...base, "-ac", "2", "-ar", "44100", "-f", "s16le", "pipe:1"]),
    runFfmpeg([...base, "-ac", "1", "-ar", "22050", "-f", "f32le", "pipe:1"])
  ]);
  if (play.length < 4 || ana.length < 4) throw new Error("Ce fichier ne contient aucune piste audio exploitable.");
  const toU8 = (b) => new Uint8Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  return {
    name: path.basename(filePath),
    path: filePath,
    duration: ana.length / 4 / 22050,
    pcm: toU8(play),
    samples: toU8(ana)
  };
});

// --------------------------------------------------------------- MIDI
ipcMain.handle("midi:save", async (_e, { name, bytes }) => {
  const r = await dialog.showSaveDialog(win, {
    title: "Enregistrer le MIDI",
    defaultPath: (name || "musique") + ".mid",
    filters: [{ name: "Fichier MIDI", extensions: ["mid"] }]
  });
  if (r.canceled || !r.filePath) return null;
  fs.writeFileSync(r.filePath, Buffer.from(bytes));
  return r.filePath;
});
ipcMain.handle("midi:open", async () => {
  const r = await dialog.showOpenDialog(win, {
    title: "Importer un MIDI",
    properties: ["openFile"],
    filters: [{ name: "Fichier MIDI", extensions: ["mid", "midi"] }]
  });
  if (r.canceled) return null;
  const b = fs.readFileSync(r.filePaths[0]);
  return { name: path.basename(r.filePaths[0]), bytes: new Uint8Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) };
});

// --------------------------------------------------------------- export MP4
let job = null;

ipcMain.handle("export:choose", async (_e, defaultName) => {
  const r = await dialog.showSaveDialog(win, {
    title: "Enregistrer la vidéo",
    defaultPath: (defaultName || "PianoMotion") + ".mp4",
    filters: [{ name: "Vidéo MP4", extensions: ["mp4"] }]
  });
  return r.canceled ? null : r.filePath;
});

ipcMain.handle("export:start", async (_e, o) => {
  if (job) throw new Error("Un export est déjà en cours.");
  const fps = Math.max(1, Math.min(120, Math.round(o.fps || 30)));
  const args = [
    "-y", "-v", "error", "-nostdin",
    "-f", "image2pipe", "-framerate", String(fps), "-c:v", "mjpeg", "-i", "pipe:0",
    "-ss", String(Math.max(0, o.audioStart || 0)), "-t", String(o.audioLength), "-i", o.audioPath,
    "-map", "0:v:0", "-map", "1:a:0",
    "-c:v", "libx264", "-preset", "veryfast", "-crf", String(o.crf ?? 18), "-profile:v", "high", "-pix_fmt", "yuv420p", "-r", String(fps),
    "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
    "-movflags", "+faststart", "-shortest", o.outPath
  ];
  const proc = spawn(ffmpegBinary(), args, { windowsHide: true, stdio: ["pipe", "ignore", "pipe"] });
  const j = { proc, err: "", dead: null, closed: null };
  proc.stderr.on("data", (d) => { j.err += d.toString(); if (j.err.length > 20000) j.err = j.err.slice(-10000); });
  proc.stdin.on("error", () => { /* géré via 'close' */ });
  j.closed = new Promise((resolve) => proc.on("close", (code) => { j.dead = code; resolve(code); }));
  proc.on("error", (e) => { j.err += "\n" + e.message; });
  job = j;
  return true;
});

ipcMain.handle("export:frame", async (_e, bytes) => {
  if (!job) throw new Error("Aucun export actif.");
  if (job.dead !== null) throw new Error("ffmpeg s'est arrêté : " + tail(job.err));
  const buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (!job.proc.stdin.write(buf)) {
    await Promise.race([new Promise((r) => job.proc.stdin.once("drain", r)), job.closed]);
  }
  if (job.dead !== null) throw new Error("ffmpeg s'est arrêté : " + tail(job.err));
  return true;
});

ipcMain.handle("export:finish", async (_e, outPath) => {
  if (!job) throw new Error("Aucun export actif.");
  const j = job;
  j.proc.stdin.end();
  const code = await j.closed;
  job = null;
  if (code !== 0) throw new Error("L'encodage vidéo a échoué (code " + code + ") : " + tail(j.err));
  return { path: outPath, size: fs.existsSync(outPath) ? fs.statSync(outPath).size : 0 };
});

ipcMain.handle("export:cancel", async (_e, outPath) => {
  if (!job) return true;
  const j = job;
  job = null;
  try { j.proc.stdin.destroy(); j.proc.kill(); } catch { /* ignore */ }
  await j.closed;
  try { if (outPath && fs.existsSync(outPath)) fs.unlinkSync(outPath); } catch { /* ignore */ }
  return true;
});

ipcMain.handle("shell:reveal", (_e, p) => { shell.showItemInFolder(p); return true; });

// --------------------------------------------------------------- démarrage
app.whenReady().then(() => {
  registerAppProtocol();
  createWindow();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });

  // Auto-test (diagnostic) : PM_SELFTEST=<audio> PM_SELFTEST_OUT=<mp4>
  if (process.env.PM_SELFTEST) {
    win.webContents.on("did-fail-load", (_e, code, desc) => { console.log("SELFTEST_FAIL load " + code + " " + desc); app.exit(2); });
    win.webContents.on("console-message", (_e, _lvl, msg) => { if (/^\[selftest\]/.test(msg)) console.log(msg); });
    win.webContents.once("did-finish-load", async () => {
      try {
        const res = await win.webContents.executeJavaScript(
          `window.__selftest(${JSON.stringify(process.env.PM_SELFTEST)}, ${JSON.stringify(process.env.PM_SELFTEST_OUT || "")}, ${Number(process.env.PM_SELFTEST_SECONDS || 4)})`,
          true
        );
        console.log("SELFTEST_RESULT " + JSON.stringify(res));
        app.exit(0);
      } catch (e) {
        console.log("SELFTEST_FAIL " + (e && e.stack || e));
        app.exit(1);
      }
    });
  }
});
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
