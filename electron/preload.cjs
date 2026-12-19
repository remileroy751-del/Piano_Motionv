const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("pianoMotion", {
  chooseAudio: () => ipcRenderer.invoke("dialog:audio"),
  readAudio: (filePath) => ipcRenderer.invoke("file:read-audio", filePath),
  isDesktop: true
});
