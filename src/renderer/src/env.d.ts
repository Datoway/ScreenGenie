/// <reference types="vite/client" />

declare module "*.vue" {
  import type { DefineComponent } from "vue";
  const component: DefineComponent<object, object, any>;
  export default component;
}

interface ScreenshotData {
  dataUrl: string;
  scaleFactor: number;
  width: number;
  height: number;
  isFullscreen?: boolean;
  openAiDrawer?: boolean;
}

interface ElectronAPI {
  captureScreen: () => void;
  captureFullscreen: () => Promise<{ success: boolean; cancelled?: boolean; error?: string }>;
  saveScreenshot: (
    dataUrl: string,
  ) => Promise<{ success: boolean; cancelled?: boolean; error?: string }>;
  copyScreenshot: (dataUrl: string) => Promise<{ success: boolean; error?: string }>;
  closeOverlay: () => void;
  onScreenshotCaptured: (callback: (data: ScreenshotData) => void) => () => void;
  minimizeApp: () => void;
  closeApp: () => void;
  getConfig: () => Promise<any>;
  saveConfig: (config: any) => Promise<boolean>;
  runOpenRouterTask: (
    taskType: string,
    imageDataUrl: string,
  ) => Promise<{ success: boolean; result?: string; error?: string }>;
  testProvider: (provider: any) => Promise<{ success: boolean; error?: string }>;
  resizeWindow: (width: number, height: number) => void;
  selectHistoryFolder: () => Promise<string | null>;
  getHistory: () => Promise<any[]>;
  deleteHistoryItem: (id: number) => Promise<boolean>;
  clearHistory: () => Promise<boolean>;
  readImageBase64: (filePath: string) => Promise<string>;
  saveToHistory: (
    imageDataUrl: string,
  ) => Promise<{ success: boolean; filePath?: string; error?: string }>;
}

interface Window {
  electronAPI: ElectronAPI;
}
