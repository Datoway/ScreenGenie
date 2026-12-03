import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("electronAPI", {
  captureScreen: () => ipcRenderer.send("capture-screen"),
  captureFullscreen: () => ipcRenderer.invoke("capture-fullscreen"),
  saveScreenshot: (dataUrl: string) => ipcRenderer.invoke("save-screenshot", dataUrl),
  copyScreenshot: (dataUrl: string) => ipcRenderer.invoke("copy-screenshot", dataUrl),
  closeOverlay: () => ipcRenderer.send("close-overlay"),
  onScreenshotCaptured: (
    callback: (data: {
      dataUrl: string;
      scaleFactor: number;
      width: number;
      height: number;
    }) => void,
  ) => {
    const listener = (_event: any, data: any) => callback(data);
    ipcRenderer.on("screenshot-captured", listener);
    return () => {
      ipcRenderer.removeListener("screenshot-captured", listener);
    };
  },
  minimizeApp: () => ipcRenderer.send("minimize-app"),
  closeApp: () => ipcRenderer.send("close-app"),
  getConfig: () => ipcRenderer.invoke("get-config"),
  saveConfig: (config: any) => ipcRenderer.invoke("save-config", config),
  runOpenRouterTask: (taskType: string, imageDataUrl: string) =>
    ipcRenderer.invoke("run-openrouter-task", { taskType, imageDataUrl }),
  testProvider: (provider: any) => ipcRenderer.invoke("test-provider", provider),
  resizeWindow: (width: number, height: number) => ipcRenderer.send("resize-window", width, height),
  selectHistoryFolder: () => ipcRenderer.invoke("select-history-folder"),
  getHistory: () => ipcRenderer.invoke("get-history"),
  deleteHistoryItem: (id: number) => ipcRenderer.invoke("delete-history-item", id),
  clearHistory: () => ipcRenderer.invoke("clear-history"),
  readImageBase64: (filePath: string) => ipcRenderer.invoke("read-image-base64", filePath),
  saveToHistory: (imageDataUrl: string) => ipcRenderer.invoke("save-to-history", imageDataUrl),
});
