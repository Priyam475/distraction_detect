const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("focusGuard", {
  showAlertOverlay: () => ipcRenderer.send("alert-show"),
  hideAlertOverlay: () => ipcRenderer.send("alert-hide"),
});