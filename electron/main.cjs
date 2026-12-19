const { app, BrowserWindow, dialog, ipcMain } = require("electron");
const path = require("node:path");
const fs = require("node:fs");

function createWindow() {
  const win = new BrowserWindow({
    width: 1500,
    height: 940,
    minWidth: 1100,
    minHeight: 720,
    backgroundColor: "#090d16",
    title: "PianoMotion Studio",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, "preload.cjs")
    }
  });
  if (app.isPackaged) win.loadFile(path.join(__dirname, "../dist/index.html"));
  else win.loadURL("http://127.0.0.1:5173");
}

app.whenReady().then(() => {
  ipcMain.handle("dialog:audio", async () => {
    const result = await dialog.showOpenDialog({
      properties: ["openFile"],
      filters: [{ name: "Fichiers audio", extensions: ["mp3", "wav", "ogg", "m4a", "aac"] }]
    });
    return result.canceled ? null : result.filePaths[0];
  });
  ipcMain.handle("file:read-audio", async (_event, filePath) => {
    if (!filePath || !fs.existsSync(filePath)) throw new Error("Fichier introuvable");
    return fs.readFileSync(filePath).toString("base64");
  });
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
