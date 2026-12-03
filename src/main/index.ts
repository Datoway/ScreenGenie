import {
  app,
  BrowserWindow,
  ipcMain,
  desktopCapturer,
  screen,
  dialog,
  clipboard,
  nativeImage,
  Tray,
  Menu,
  globalShortcut,
} from "electron";
import path from "path";
import fs from "fs";
import { is } from "@electron-toolkit/utils";
import {
  initDatabase,
  saveHistoryEntry,
  getHistoryEntries,
  deleteHistoryEntry,
  clearAllHistory,
  saveSettingsToDb,
  getSettingsFromDb,
} from "./db";

// Config file path
const configPath = path.join(app.getPath("userData"), "config.json");

const DEFAULT_PROVIDERS = [
  {
    id: "openrouter",
    name: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    apiKey: "",
    organizationId: "",
    models: ["nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free"],
  },
];

const DEFAULT_CONFIG = {
  openRouterApiKey: "",
  providers: DEFAULT_PROVIDERS,
  tasks: {
    ocr: {
      providerId: "openrouter",
      model: "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
      prompt:
        "Extract all text from the image as plain text. Keep the formatting, hierarchy, and line breaks as close to the original as possible. Do not include any greeting or conversational filler.",
    },
    table: {
      providerId: "openrouter",
      model: "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
      prompt:
        "Detect any table in this image and convert it to clean Markdown format. Output ONLY the markdown table, no conversational text.",
    },
    description: {
      providerId: "openrouter",
      model: "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
      prompt:
        "Provide a detailed description and analysis of this image. Describe what you see, including key components, colors, and layout.",
    },
    explainCode: {
      providerId: "openrouter",
      model: "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
      prompt:
        "Identify if there is programming code in this image. If so, extract the code block and explain what it does step by step. If not, state that no code was found.",
    },
  },
};

function loadConfig() {
  try {
    // Attempt loading from SQLite database first
    const dbConfig = getSettingsFromDb();
    if (dbConfig) {
      return dbConfig;
    }

    // Fallback to legacy config.json if present
    if (fs.existsSync(configPath)) {
      const data = fs.readFileSync(configPath, "utf8");
      const parsed = JSON.parse(data);
      const config = {
        ...DEFAULT_CONFIG,
        ...parsed,
        tasks: {
          ...DEFAULT_CONFIG.tasks,
          ...(parsed.tasks || {}),
        },
      };

      // Ensure providers are initialized
      if (!config.providers) {
        config.providers = JSON.parse(JSON.stringify(DEFAULT_PROVIDERS));
        // Port legacy API key
        if (config.openRouterApiKey) {
          const orProv = config.providers.find((p: any) => p.id === "openrouter");
          if (orProv) {
            orProv.apiKey = config.openRouterApiKey;
          }
        }
      }

      // Ensure tasks have providerId
      for (const key of Object.keys(config.tasks)) {
        const task = config.tasks[key];
        if (!task.providerId) {
          const matched = config.providers.find((p: any) => p.models.includes(task.model));
          task.providerId = matched
            ? matched.id
            : config.providers[2]?.id || config.providers[0]?.id;
        }
      }

      if (config.historyEnabled === undefined) {
        config.historyEnabled = false;
      }
      if (config.historyFolder === undefined || config.historyFolder === "") {
        config.historyFolder = path.join(app.getPath("pictures"), "Screen Genie");
      }

      // Migrate into SQLite DB with encrypted API keys
      saveSettingsToDb(config);

      return config;
    }
  } catch (error) {
    console.error("Failed to load config:", error);
  }
  const defaultConfig = JSON.parse(JSON.stringify(DEFAULT_CONFIG));
  defaultConfig.historyEnabled = false;
  defaultConfig.historyFolder = path.join(app.getPath("pictures"), "Screen Genie");
  saveSettingsToDb(defaultConfig);
  return defaultConfig;
}

function saveConfig(config: any) {
  try {
    const success = saveSettingsToDb(config);
    return success;
  } catch (error) {
    console.error("Failed to save config:", error);
    return false;
  }
}

let mainWindow: BrowserWindow | null = null;
let overlayWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;

function getResourcePath(fileName: string): string {
  return is.dev
    ? path.join(__dirname, "../../resources", fileName)
    : path.join(process.resourcesPath, fileName);
}

function getAppIcon(): Electron.NativeImage {
  const iconPath = getResourcePath("icon.png");

  if (fs.existsSync(iconPath)) {
    const image = nativeImage.createFromPath(iconPath);
    if (!image.isEmpty()) {
      return image;
    }
  }

  console.warn(`App icon missing or invalid at: ${iconPath}`);
  return nativeImage.createEmpty();
}

function getTrayIcon(): Electron.NativeImage | string {
  if (process.platform === "win32") {
    const icoPath = getResourcePath("icon.ico");
    if (fs.existsSync(icoPath)) {
      return icoPath;
    }
  }

  return getAppIcon();
}

function showMainWindow(): void {
  if (mainWindow) {
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
    }
    mainWindow.show();
    mainWindow.focus();
  } else {
    createMainWindow();
  }
}

function createTray(): void {
  const icon = getTrayIcon();

  tray = new Tray(icon);
  tray.setToolTip("Screen Genie");

  const contextMenu = Menu.buildFromTemplate([
    {
      label: "Show",
      accelerator: "CommandOrControl+Alt+S",
      click: (): void => {
        showMainWindow();
      },
    },
    {
      label: "Hide",
      click: (): void => {
        if (mainWindow) {
          mainWindow.hide();
        }
      },
    },
    { type: "separator" },
    {
      label: "Quit",
      click: (): void => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);

  tray.on("double-click", () => {
    if (mainWindow) {
      if (mainWindow.isVisible()) {
        mainWindow.hide();
      } else {
        showMainWindow();
      }
    }
  });
}

function createMainWindow(): void {
  const icon = getAppIcon();
  mainWindow = new BrowserWindow({
    width: 380,
    height: 320,
    frame: false,
    transparent: true,
    resizable: true,
    alwaysOnTop: true,
    icon,
    webPreferences: {
      preload: path.join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  if (is.dev && process.env["ELECTRON_RENDERER_URL"]) {
    mainWindow.loadURL(process.env["ELECTRON_RENDERER_URL"]);
  } else {
    mainWindow.loadFile(path.join(__dirname, "../renderer/index.html"));
  }

  // Open external dev tools if needed during development
  // mainWindow.webContents.openDevTools({ mode: 'detach' })

  mainWindow.on("close", (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

function createOverlayWindow(
  display: Electron.Display,
  screenshotDataUrl: string,
  options: { isFullscreen?: boolean; openAiDrawer?: boolean } = {},
): void {
  if (overlayWindow) {
    overlayWindow.destroy();
  }

  // Define overlay window bounds matching the display where the cursor resides
  overlayWindow = new BrowserWindow({
    x: display.bounds.x,
    y: display.bounds.y,
    width: display.bounds.width,
    height: display.bounds.height,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    fullscreen: true,
    skipTaskbar: true,
    enableLargerThanScreen: true,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // Make sure it takes up the exact monitor bounds (especially on multiple monitor configurations)
  overlayWindow.setBounds({
    x: display.bounds.x,
    y: display.bounds.y,
    width: display.bounds.width,
    height: display.bounds.height,
  });

  if (is.dev && process.env["ELECTRON_RENDERER_URL"]) {
    overlayWindow.loadURL(`${process.env["ELECTRON_RENDERER_URL"]}#/overlay`);
  } else {
    overlayWindow.loadFile(path.join(__dirname, "../renderer/index.html"), {
      hash: "overlay",
    });
  }

  overlayWindow.webContents.once("did-finish-load", () => {
    overlayWindow?.webContents.send("screenshot-captured", {
      dataUrl: screenshotDataUrl,
      scaleFactor: display.scaleFactor,
      width: display.bounds.width,
      height: display.bounds.height,
      isFullscreen: options.isFullscreen || false,
      openAiDrawer: options.openAiDrawer || false,
    });
  });

  overlayWindow.on("closed", () => {
    overlayWindow = null;
  });
}

app.whenReady().then(() => {
  initDatabase();
  createMainWindow();
  createTray();

  // Register global shortcut to show app when hidden
  globalShortcut.register("CommandOrControl+Alt+S", () => {
    showMainWindow();
  });

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on("will-quit", () => {
  globalShortcut.unregisterAll();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

// IPC Handler - Capture Screen
ipcMain.on("capture-screen", () => {
  if (mainWindow) {
    mainWindow.hide();
  }
  // Short delay to ensure the control panel window is fully hidden before capturing
  setTimeout(async () => {
    try {
      const cursorPoint = screen.getCursorScreenPoint();
      const activeDisplay = screen.getDisplayNearestPoint(cursorPoint);
      const displays = screen.getAllDisplays();
      const activeIndex = displays.findIndex((d) => d.id === activeDisplay.id);

      // We capture with thumbnail size equal to physical pixel dimensions to avoid pixelation
      const sources = await desktopCapturer.getSources({
        types: ["screen"],
        thumbnailSize: {
          width: Math.round(activeDisplay.bounds.width * activeDisplay.scaleFactor),
          height: Math.round(activeDisplay.bounds.height * activeDisplay.scaleFactor),
        },
      });

      // Try matching by index first, then fall back to ID or first screen
      let activeSource = sources[activeIndex];
      if (!activeSource) {
        activeSource =
          sources.find((s) => s.name.toLowerCase().includes((activeIndex + 1).toString())) ||
          sources[0];
      }

      if (!activeSource) {
        throw new Error("No display capture sources available.");
      }

      const screenshotDataUrl = activeSource.thumbnail.toDataURL();
      createOverlayWindow(activeDisplay, screenshotDataUrl);
    } catch (err) {
      console.error("Capture failure:", err);
      if (mainWindow) {
        mainWindow.show();
      }
    }
  }, 250);
});

// IPC Handler - Capture Fullscreen Instacopy & Open in AI Assistant
ipcMain.handle("capture-fullscreen", async () => {
  if (mainWindow) {
    mainWindow.hide();
  }

  return new Promise((resolve) => {
    setTimeout(async () => {
      try {
        const cursorPoint = screen.getCursorScreenPoint();
        const activeDisplay = screen.getDisplayNearestPoint(cursorPoint);
        const displays = screen.getAllDisplays();
        const activeIndex = displays.findIndex((d) => d.id === activeDisplay.id);

        const sources = await desktopCapturer.getSources({
          types: ["screen"],
          thumbnailSize: {
            width: Math.round(activeDisplay.bounds.width * activeDisplay.scaleFactor),
            height: Math.round(activeDisplay.bounds.height * activeDisplay.scaleFactor),
          },
        });

        let activeSource = sources[activeIndex];
        if (!activeSource) {
          activeSource =
            sources.find((s) => s.name.toLowerCase().includes((activeIndex + 1).toString())) ||
            sources[0];
        }

        if (!activeSource) {
          throw new Error("No display capture sources available.");
        }

        const screenshotDataUrl = activeSource.thumbnail.toDataURL();
        const image = nativeImage.createFromDataURL(screenshotDataUrl);
        clipboard.writeImage(image);

        createOverlayWindow(activeDisplay, screenshotDataUrl, {
          isFullscreen: true,
          openAiDrawer: true,
        });

        resolve({ success: true });
      } catch (err: any) {
        console.error("Fullscreen capture failure:", err);
        if (mainWindow) {
          mainWindow.show();
        }
        resolve({ success: false, error: err.message });
      }
    }, 250);
  });
});

// IPC Handler - Save Crop to File
ipcMain.handle("save-screenshot", async (_event, dataUrl: string) => {
  try {
    // Close overlay window and show main window before prompting save dialog
    if (overlayWindow) {
      overlayWindow.close();
      overlayWindow = null;
    }
    if (mainWindow) {
      mainWindow.show();
    }

    const { filePath } = await dialog.showSaveDialog({
      title: "Save Screenshot",
      defaultPath: path.join(app.getPath("pictures"), `screenshot_${Date.now()}.png`),
      filters: [{ name: "PNG Images", extensions: ["png"] }],
    });

    if (filePath) {
      const base64Data = dataUrl.replace(/^data:image\/png;base64,/, "");
      const buffer = Buffer.from(base64Data, "base64");
      await fs.promises.writeFile(filePath, buffer);
      return { success: true, filePath };
    }
    return { success: false, cancelled: true };
  } catch (error: any) {
    console.error("Save failure:", error);
    return { success: false, error: error.message };
  }
});

// IPC Handler - Copy Crop to Clipboard
ipcMain.handle("copy-screenshot", async (_event, dataUrl: string) => {
  try {
    const image = nativeImage.createFromDataURL(dataUrl);
    clipboard.writeImage(image);
    return { success: true };
  } catch (error: any) {
    console.error("Copy failure:", error);
    return { success: false, error: error.message };
  }
});

// IPC Handler - Save Crop directly to History (without AI task)
ipcMain.handle("save-to-history", async (_event, dataUrl: string) => {
  try {
    const config = loadConfig();
    const folder = config.historyFolder || path.join(app.getPath("pictures"), "Screen Genie");
    if (!fs.existsSync(folder)) {
      fs.mkdirSync(folder, { recursive: true });
    }
    const filename = `screenshot_${Date.now()}.png`;
    const screenshotPath = path.join(folder, filename);

    const base64Data = dataUrl.replace(/^data:image\/\w+;base64,/, "");
    const buffer = Buffer.from(base64Data, "base64");
    await fs.promises.writeFile(screenshotPath, buffer);

    saveHistoryEntry(screenshotPath, "manual_crop", "Manual Crop", "");
    return { success: true, filePath: screenshotPath };
  } catch (error: any) {
    console.error("Save to history failure:", error);
    return { success: false, error: error.message };
  }
});

// IPC Handler - Close Overlay and Restore Control Panel
ipcMain.on("close-overlay", () => {
  if (overlayWindow) {
    overlayWindow.close();
    overlayWindow = null;
  }
  if (mainWindow) {
    mainWindow.show();
  }
});

// IPC Handler - Window controls for Main Dashboard
ipcMain.on("minimize-app", () => {
  if (mainWindow) mainWindow.minimize();
});

ipcMain.on("close-app", () => {
  if (mainWindow) {
    mainWindow.close();
  }
});

ipcMain.on("resize-window", (_event, width: number, height: number) => {
  if (mainWindow) {
    mainWindow.setSize(width, height);
  }
});

// IPC Handlers - Smart AI configuration & OpenRouter proxy
ipcMain.handle("get-config", () => {
  return loadConfig();
});

ipcMain.handle("save-config", (_event, config) => {
  return saveConfig(config);
});

ipcMain.handle("run-openrouter-task", async (_event, { taskType, imageDataUrl }) => {
  try {
    const config = loadConfig();
    const taskConfig = config.tasks[taskType];
    if (!taskConfig) {
      throw new Error(`Invalid task type: ${taskType}`);
    }

    const providerId = taskConfig.providerId;
    let provider = config.providers?.find((p: any) => p.id === providerId);
    if (!provider) {
      provider = config.providers?.find((p: any) => p.id === "openrouter") || config.providers?.[0];
    }
    if (!provider) {
      throw new Error("No LLM provider configured. Please check AI Settings.");
    }

    const apiKey = provider.apiKey || (provider.id === "openrouter" ? config.openRouterApiKey : "");
    const base64Data = imageDataUrl.replace(/^data:image\/\w+;base64,/, "");

    const { OpenAI } = await import("openai");
    const client = new OpenAI({
      baseURL: provider.baseUrl,
      apiKey: apiKey || "",
      defaultHeaders:
        provider.id === "openrouter"
          ? {
              "HTTP-Referer": "https://github.com/Antigravity/screen-genie",
              "X-OpenRouter-Title": "Screen Jini",
            }
          : undefined,
    });

    const response = await client.chat.completions.create({
      model: taskConfig.model,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: taskConfig.prompt,
            },
            {
              type: "image_url",
              image_url: {
                url: `data:image/png;base64,${base64Data}`,
              },
            },
          ],
        },
      ],
      stream: false,
      reasoning_effort: "low",
    });

    console.log("Response:", response);
    const resultText = response.choices?.[0]?.message?.content || "";

    // Save history if enabled
    if (config.historyEnabled) {
      try {
        const folder = config.historyFolder || path.join(app.getPath("pictures"), "Screen Genie");
        if (!fs.existsSync(folder)) {
          fs.mkdirSync(folder, { recursive: true });
        }
        const filename = `screenshot_${Date.now()}.png`;
        const screenshotPath = path.join(folder, filename);

        const base64Data = imageDataUrl.replace(/^data:image\/\w+;base64,/, "");
        const buffer = Buffer.from(base64Data, "base64");
        await fs.promises.writeFile(screenshotPath, buffer);

        // Save to database
        saveHistoryEntry(screenshotPath, taskType, taskConfig.prompt, resultText);
      } catch (saveErr) {
        console.error("Failed to save history entry in run-openrouter-task:", saveErr);
      }
    }

    return { success: true, result: resultText };
  } catch (error: any) {
    console.error("Task execution failed:", error);
    return {
      success: false,
      error: error.message || "Unknown error occurred",
    };
  }
});

// IPC Handlers - History Operations
ipcMain.handle("select-history-folder", async () => {
  const result = await dialog.showOpenDialog({
    properties: ["openDirectory", "createDirectory"],
    title: "Select History Screenshots Folder",
  });
  if (!result.canceled && result.filePaths.length > 0) {
    return result.filePaths[0];
  }
  return null;
});

ipcMain.handle("get-history", () => {
  return getHistoryEntries();
});

ipcMain.handle("delete-history-item", (_event, id) => {
  return deleteHistoryEntry(id);
});

ipcMain.handle("clear-history", () => {
  return clearAllHistory();
});

ipcMain.handle("read-image-base64", async (_event, filePath) => {
  try {
    if (filePath && fs.existsSync(filePath)) {
      const data = await fs.promises.readFile(filePath);
      return `data:image/png;base64,${data.toString("base64")}`;
    }
  } catch (err) {
    console.error("Failed to read image as base64:", err);
  }
  return "";
});

ipcMain.handle("test-provider", async (_event, provider) => {
  try {
    const { OpenAI } = await import("openai");
    const client = new OpenAI({
      baseURL: provider.baseUrl,
      apiKey: provider.apiKey || "dummy-key",
      defaultHeaders:
        provider.id === "openrouter"
          ? {
              "HTTP-Referer": "https://github.com/Antigravity/screen-genie",
              "X-OpenRouter-Title": "Screen Jini",
            }
          : undefined,
      timeout: 10000,
    });
    // Call models.list to check API endpoint connectivity and authorization
    await client.models.list();
    return { success: true };
  } catch (error: any) {
    console.error("Provider test failed:", error);
    return { success: false, error: error.message || "Connection failed" };
  }
});
