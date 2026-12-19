const { contextBridge, ipcRenderer, webUtils } = require("electron");
const inv = (ch) => (...a) => ipcRenderer.invoke(ch, ...a);
contextBridge.exposeInMainWorld("pianoMotion", {
  isDesktop: true,
  pickAudio: inv("audio:pick"),
  prepareAudio: inv("audio:prepare"),
  pathForFile: (file) => webUtils.getPathForFile(file),
  saveMidi: inv("midi:save"),
  openMidi: inv("midi:open"),
  chooseVideoPath: inv("export:choose"),
  exportStart: inv("export:start"),
  exportFrame: inv("export:frame"),
  exportFinish: inv("export:finish"),
  exportCancel: inv("export:cancel"),
  reveal: inv("shell:reveal")
});
