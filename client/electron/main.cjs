const { app, BrowserWindow, ipcMain, screen } = require("electron");
const path = require("path");

let mainWindow = null;
let overlayWindow = null;
let mirrorWindow = null;

const isDev = !app.isPackaged;

function quarterMirrorBounds() {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  const w = Math.round(width * 0.27);
  const h = Math.round(height * 0.27);
  const margin = 16;
  return {
    width: w,
    height: h,
    x: width - w - margin,
    y: height - h - margin,
  };
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1100,
    height: 720,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: "#0c0f14",
    title: "Focus Guard",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (isDev) {
    mainWindow.loadURL("http://127.0.0.1:5173");
  } else {
    mainWindow.loadFile(path.join(__dirname, "../dist/index.html"));
  }

  mainWindow.on("closed", () => {
    mainWindow = null;
    if (overlayWindow) overlayWindow.close();
    if (mirrorWindow) mirrorWindow.close();
  });
}

function createOverlayWindow() {
  const { width, height } = screen.getPrimaryDisplay().bounds;
  overlayWindow = new BrowserWindow({
    width,
    height,
    x: 0,
    y: 0,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    focusable: false,
    hasShadow: false,
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });
  if (process.platform === "win32") {
    overlayWindow.setAlwaysOnTop(true, "screen-saver");
  }
  overlayWindow.setIgnoreMouseEvents(true, { forward: true });
  overlayWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  const overlayUrl = isDev
    ? "http://127.0.0.1:5173/#/overlay"
    : `file://${path.join(__dirname, "../dist/index.html")}#/overlay`;

  overlayWindow.loadURL(overlayUrl);
}

function createMirrorWindow() {
  const bounds = quarterMirrorBounds();
  mirrorWindow = new BrowserWindow({
    ...bounds,
    frame: false,
    transparent: false,
    alwaysOnTop: true,
    skipTaskbar: false,
    resizable: true,
    minimizable: true,
    maximizable: false,
    title: "Focus Guard Mirror",
    backgroundColor: "#0c0f14",
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });
  if (process.platform === "win32") {
    mirrorWindow.setAlwaysOnTop(true, "floating");
  }
  mirrorWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  const mirrorUrl = isDev
    ? "http://127.0.0.1:5173/#/mirror"
    : `file://${path.join(__dirname, "../dist/index.html")}#/mirror`;

  mirrorWindow.loadURL(mirrorUrl);
}

ipcMain.on("alert-show", () => {
  if (!overlayWindow) createOverlayWindow();
  overlayWindow.showInactive();
  if (process.platform === "win32") {
    overlayWindow.setAlwaysOnTop(true, "screen-saver");
  }
  overlayWindow.moveTop();
});

ipcMain.on("alert-hide", () => {
  if (overlayWindow) overlayWindow.hide();
});

app.whenReady().then(() => {
  createMainWindow();
  createOverlayWindow();
  createMirrorWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});