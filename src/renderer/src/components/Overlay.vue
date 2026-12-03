<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed } from "vue";

interface ScreenshotData {
  dataUrl: string;
  scaleFactor: number;
  width: number;
  height: number;
  isFullscreen?: boolean;
  openAiDrawer?: boolean;
}

// Selectors / Refs
const screenshotImg = ref<HTMLImageElement | null>(null);
const screenshotData = ref<ScreenshotData | null>(null);

// AI Drawer States
const aiDrawerOpen = ref(false);
const showSettingsPanel = ref(false);
const showApiKey = ref(false);
const loading = ref(false);
const loadingStatus = ref("");
const result = ref("");
const taskError = ref("");
const croppedPreviewUrl = ref<string | null>(null);


const toggleAiDrawer = async (): Promise<void> => {
  aiDrawerOpen.value = !aiDrawerOpen.value;
  if (aiDrawerOpen.value) {
    croppedPreviewUrl.value = getCroppedDataUrl();
    await loadConfigData();
  }
};

const closePanel = (): void => {
  aiDrawerOpen.value = false;
  window.electronAPI.closeOverlay();
};

const activeSettingsTab = ref("general");
const showHistoryPanel = ref(false);
const historyEntries = ref<any[]>([]);
const openHistoryItemKey = ref<number | null>(null);
const imageCache = ref<Record<string, string>>({});

const loadImage = async (filePath: string): Promise<string> => {
  if (!filePath) return "";
  if (imageCache.value[filePath]) return imageCache.value[filePath];
  try {
    const base64 = await window.electronAPI.readImageBase64(filePath);
    imageCache.value[filePath] = base64;
    return base64;
  } catch (err) {
    console.error("Failed to load image:", err);
    return "";
  }
};

const loadHistory = async (): Promise<void> => {
  try {
    const data = await window.electronAPI.getHistory();
    historyEntries.value = data;
    for (const item of data) {
      if (item.screenshot_path) {
        loadImage(item.screenshot_path);
      }
    }
  } catch (error) {
    console.error(error);
    showFeedback("Failed to load history", "error");
  }
};

const deleteHistoryItem = async (id: number): Promise<void> => {
  try {
    const success = await window.electronAPI.deleteHistoryItem(id);
    if (success) {
      showFeedback("History entry deleted", "success");
      await loadHistory();
    } else {
      showFeedback("Failed to delete entry", "error");
    }
  } catch (error: any) {
    showFeedback("Delete error: " + error.message, "error");
  }
};

const copyHistoryResponse = async (text: string): Promise<void> => {
  try {
    await navigator.clipboard.writeText(text);
    showFeedback("Response copied to clipboard!", "success");
  } catch (err) {
    console.error(err);
    showFeedback("Failed to copy response", "error");
  }
};

const toggleHistoryPanel = (): void => {
  showHistoryPanel.value = !showHistoryPanel.value;
  if (showHistoryPanel.value) {
    showSettingsPanel.value = false;
    loadHistory();
  }
};
const editingProvider = ref<any>(null);
const feedbackMsg = ref("");
const feedbackType = ref<"success" | "error" | "info">("success");

const showFeedback = (msg: string, type: "success" | "error" | "info" = "success") => {
  feedbackMsg.value = msg;
  feedbackType.value = type;
  setTimeout(() => {
    if (feedbackMsg.value === msg) {
      feedbackMsg.value = "";
    }
  }, 4000);
};

const config = ref<any>({
  openRouterApiKey: "",
  providers: [],
  tasks: {
    ocr: { providerId: "openrouter", model: "", prompt: "" },
    table: { providerId: "openrouter", model: "", prompt: "" },
    description: { providerId: "openrouter", model: "", prompt: "" },
    explainCode: { providerId: "openrouter", model: "", prompt: "" },
  },
});

const getModelsForProvider = (providerId: string): string[] => {
  const provider = config.value.providers?.find((p: any) => p.id === providerId);
  return provider?.models || [];
};

const onProviderChange = (taskKey: string): void => {
  const providerId = config.value.tasks[taskKey].providerId;
  const models = getModelsForProvider(providerId);
  if (models.length > 0) {
    config.value.tasks[taskKey].model = models[0];
  } else {
    config.value.tasks[taskKey].model = "";
  }
};

const openTaskKey = ref<string | null>(null);
const defaultTaskKeys = ["ocr", "table", "description", "explainCode"];

const isDefaultTask = (key: string): boolean => {
  return defaultTaskKeys.includes(key);
};

const getTaskLabel = (taskKey: string): string => {
  const defaultLabels: Record<string, string> = {
    ocr: 'Text Extraction (OCR)',
    table: 'Table Detection',
    description: 'Image Description',
    explainCode: 'Code Explanation',
  };
  return defaultLabels[taskKey] || config.value.tasks[taskKey]?.label || taskKey;
};

const toggleTaskAccordion = (key: string): void => {
  openTaskKey.value = openTaskKey.value === key ? null : key;
};

const addCustomTask = (): void => {
  const newKey = "task-" + Date.now();
  if (!config.value.tasks) {
    config.value.tasks = {};
  }
  const defaultProvider = config.value.providers?.[0]?.id || "openrouter";
  const defaultModel = config.value.providers?.[0]?.models?.[0] || "";

  config.value.tasks[newKey] = {
    label: "New Task",
    desc: "Custom prompt task",
    providerId: defaultProvider,
    model: defaultModel,
    prompt: "Enter your prompt here..."
  };

  openTaskKey.value = newKey;
  showFeedback("New task added! Configure it below.", "success");
};

const deleteCustomTask = (taskKey: string): void => {
  if (isDefaultTask(taskKey)) return;
  const name = config.value.tasks[taskKey]?.label || "Custom Task";
  delete config.value.tasks[taskKey];
  if (openTaskKey.value === taskKey) {
    openTaskKey.value = null;
  }
  showFeedback(`Deleted task "${name}"`, "info");
};

const computedTaskList = computed(() => {
  const defaultTasks: Record<string, { label: string; desc: string; icon: string }> = {
    ocr: {
      label: "Extract Text (OCR)",
      desc: "Extract structured text from image",
      icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><path d="M4 7V4h16v3M9 20h6M12 4v16"/></svg>`,
    },
    table: {
      label: "Table to Markdown",
      desc: "Convert data table to MD text",
      icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="3" y1="15" x2="21" y2="15"/><line x1="9" y1="3" x2="9" y2="21"/><line x1="15" y1="3" x2="15" y2="21"/></svg>`,
    },
    description: {
      label: "Image Analysis",
      desc: "Describe visual contents",
      icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>`,
    },
    explainCode: {
      label: "Explain Code",
      desc: "Analyze code step by step",
      icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>`,
    },
  };

  const tasks: Record<string, { label: string; desc: string; icon: string }> = { ...defaultTasks };

  if (config.value && config.value.tasks) {
    for (const key of Object.keys(config.value.tasks)) {
      if (!defaultTasks[key]) {
        const task = config.value.tasks[key];
        tasks[key] = {
          label: task.label || task.name || key,
          desc: task.desc || task.description || "Custom prompt task",
          icon: task.icon || `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>`,
        };
      }
    }
  }

  return tasks;
});

const openProvidersList = () => {
  activeSettingsTab.value = "providers";
};

const closeProvidersList = () => {
  activeSettingsTab.value = "general";
};

const openAddProvider = () => {
  editingProvider.value = {
    id: "",
    name: "",
    baseUrl: "",
    apiKey: "",
    organizationId: "",
    models: [""]
  };
  activeSettingsTab.value = "edit-provider";
};

const openEditProvider = (provider: any) => {
  editingProvider.value = JSON.parse(JSON.stringify(provider));
  if (!editingProvider.value.models || editingProvider.value.models.length === 0) {
    editingProvider.value.models = [""];
  }
  activeSettingsTab.value = "edit-provider";
};

const addModelRow = () => {
  editingProvider.value.models.push("");
};

const deleteModelRow = (index: number | string) => {
  editingProvider.value.models.splice(Number(index), 1);
};

const testProvider = async () => {
  if (!editingProvider.value.name?.trim()) {
    showFeedback("Please enter a provider name to test.", "error");
    return;
  }
  if (!editingProvider.value.baseUrl?.trim()) {
    showFeedback("Please enter a base URL to test.", "error");
    return;
  }

  showFeedback("Testing provider connection...", "info");

  try {
    const testObj = {
      ...editingProvider.value,
      name: editingProvider.value.name.trim(),
      baseUrl: editingProvider.value.baseUrl.trim(),
      models: editingProvider.value.models.filter((m: string) => m.trim() !== "")
    };

    const res = await window.electronAPI.testProvider(JSON.parse(JSON.stringify(testObj)));
    if (res.success) {
      showFeedback("✓ Connection successful!", "success");
    } else {
      showFeedback("✗ Test failed: " + res.error, "error");
    }
  } catch (err: any) {
    showFeedback("✗ Connection error: " + err.message, "error");
  }
};

const saveProvider = () => {
  if (!editingProvider.value.name?.trim()) {
    showFeedback("Provider name is required.", "error");
    return;
  }
  if (!editingProvider.value.baseUrl?.trim()) {
    showFeedback("Base URL is required.", "error");
    return;
  }

  const cleanModels = editingProvider.value.models
    .map((m: string) => m.trim())
    .filter((m: string) => m !== "");

  if (cleanModels.length === 0) {
    showFeedback("At least one model is required.", "error");
    return;
  }

  const updatedProvider = {
    ...editingProvider.value,
    name: editingProvider.value.name.trim(),
    baseUrl: editingProvider.value.baseUrl.trim(),
    models: cleanModels
  };

  if (!config.value.providers) {
    config.value.providers = [];
  }

  if (updatedProvider.id) {
    // Edit
    const idx = config.value.providers.findIndex((p: any) => p.id === updatedProvider.id);
    if (idx !== -1) {
      config.value.providers[idx] = updatedProvider;
    }
  } else {
    // Add
    updatedProvider.id = "provider-" + Date.now();
    config.value.providers.push(updatedProvider);
  }

  activeSettingsTab.value = "providers";
  showFeedback("Provider saved successfully!", "success");
};

const deleteProvider = (providerId: string) => {
  if (!config.value.providers) return;

  const prov = config.value.providers.find((p: any) => p.id === providerId);
  const name = prov ? prov.name : "";

  config.value.providers = config.value.providers.filter((p: any) => p.id !== providerId);

  // Sync tasks using this provider
  for (const taskKey of Object.keys(config.value.tasks)) {
    const task = config.value.tasks[taskKey];
    if (task.providerId === providerId) {
      task.providerId = config.value.providers[0]?.id || "";
      task.model = config.value.providers[0]?.models?.[0] || "";
    }
  }

  showFeedback(`Deleted provider "${name}"`, "info");
};

const missingApiKeys = computed(() => {
  if (!config.value.providers || !config.value.tasks) return false;
  for (const taskKey of ["ocr", "table", "description", "explainCode"]) {
    const task = config.value.tasks[taskKey];
    if (task) {
      const provider = config.value.providers.find((p: any) => p.id === task.providerId);
      if (provider) {
        const hasKey = provider.apiKey || (provider.id === 'openrouter' && config.value.openRouterApiKey);
        const isLocal = provider.baseUrl.includes('localhost') || provider.baseUrl.includes('127.0.0.1');
        if (!hasKey && !isLocal) {
          return true;
        }
      }
    }
  }
  return false;
});

const isTaskDisabled = (taskKey: string): boolean => {
  if (loading.value || !croppedPreviewUrl.value) return true;
  if (!config.value.tasks) return true;
  const task = config.value.tasks[taskKey];
  if (!task) return true;
  const provider = config.value.providers?.find((p: any) => p.id === task.providerId);
  if (!provider) return true;
  
  const hasKey = provider.apiKey || (provider.id === 'openrouter' && config.value.openRouterApiKey);
  const isLocal = provider.baseUrl.includes('localhost') || provider.baseUrl.includes('127.0.0.1');
  return !hasKey && !isLocal;
};

const loadConfigData = async (): Promise<void> => {
  try {
    const loaded = await window.electronAPI.getConfig();
    config.value = loaded;
  } catch (err) {
    console.error("Failed to load settings", err);
  }
};

const saveSettings = async (): Promise<void> => {
  try {
    const success = await window.electronAPI.saveConfig(JSON.parse(JSON.stringify(config.value)));
    if (success) {
      showSettingsPanel.value = false;
    }
  } catch (err) {
    console.error("Failed to save config", err);
  }
};

const runTask = async (taskKey: string): Promise<void> => {
  const croppedDataUrl = getCroppedDataUrl() || croppedPreviewUrl.value;
  if (!croppedDataUrl) {
    taskError.value = "Failed to extract crop selection image data.";
    return;
  }

  const task = config.value.tasks[taskKey];
  const provider = config.value.providers?.find((p: any) => p.id === task.providerId);
  const providerName = provider ? provider.name : "AI Provider";

  loading.value = true;
  result.value = "";
  taskError.value = "";
  loadingStatus.value = `Calling ${providerName}... (${task.model})`;

  try {
    const res = await window.electronAPI.runOpenRouterTask(taskKey, croppedDataUrl);
    if (res.success) {
      result.value = res.result || "";
    } else {
      taskError.value = res.error || `${providerName} returned an error.`;
    }
  } catch (err: any) {
    taskError.value = err.message || "Network request failed.";
  } finally {
    loading.value = false;
  }
};

const copyResult = async (): Promise<void> => {
  if (!result.value) return;
  try {
    await navigator.clipboard.writeText(result.value);
  } catch (err) {
    console.error("Clipboard copy failed", err);
  }
};

const updateCroppedPreview = (): void => {
  if (aiDrawerOpen.value) {
    croppedPreviewUrl.value = getCroppedDataUrl();
  }
};

const selectionBox = ref({
  left: 0,
  top: 0,
  width: 0,
  height: 0,
  visible: false,
});

const cropToolbarRef = ref<HTMLElement | null>(null);

const toolbarStyle = ref<Record<string, string>>({
  left: "50%",
  top: "auto",
  bottom: "-56px",
});

const maskVisible = ref(true);

// Mouse Drag State variables (non-reactive for performance)
const isDragging = ref(false);
const isResizing = ref(false);
const isMoving = ref(false);
let resizeHandle = "";
let startX = 0;
let startY = 0;

let initialRect = { left: 0, top: 0, width: 0, height: 0, startX: 0, startY: 0 };
let moveStart = { left: 0, top: 0, startX: 0, startY: 0 };

let unsubscribeScreenshot: (() => void) | null = null;

// Adjust floating toolbar position dynamically to prevent off-screen renders
const adjustToolbarPosition = (): void => {
  const box = selectionBox.value;
  const viewportW = window.innerWidth;
  const viewportH = window.innerHeight;
  const margin = 10;

  // Measure actual toolbar width or use safe fallback
  const toolbarWidth = cropToolbarRef.value?.offsetWidth || 370;
  const halfW = toolbarWidth / 2;

  // Calculate center X position clamped within viewport bounds
  const boxCenterX = box.left + box.width / 2;
  const clampedCenterX = Math.max(halfW + margin, Math.min(viewportW - halfW - margin, boxCenterX));
  const relativeLeft = clampedCenterX - box.left;

  // Calculate vertical position (below, above, or inside box)
  let topStyle = "auto";
  let bottomStyle = "-56px";

  const bottomBound = box.top + box.height;

  if (bottomBound + 65 > viewportH) {
    if (box.top - 65 > 0) {
      // Position above the selection box
      topStyle = "-56px";
      bottomStyle = "auto";
    } else {
      // Position inside the selection box (anchored to bottom)
      topStyle = "auto";
      bottomStyle = "10px";
    }
  } else {
    // Default position below the selection box
    topStyle = "auto";
    bottomStyle = "-56px";
  }

  toolbarStyle.value = {
    left: `${relativeLeft}px`,
    top: topStyle,
    bottom: bottomStyle,
  };
};

// Draw the crop using an off-screen canvas based on display scaling factor
const getCroppedDataUrl = (): string | null => {
  if (!screenshotData.value || !screenshotImg.value) return null;

  const { left, top, width, height } = selectionBox.value;
  const scale = screenshotData.value.scaleFactor;

  // Map CSS coordinates to physical pixels
  const cropX = Math.round(left * scale);
  const cropY = Math.round(top * scale);
  const cropW = Math.round(width * scale);
  const cropH = Math.round(height * scale);

  if (cropW <= 0 || cropH <= 0) return null;

  const canvas = document.createElement("canvas");
  canvas.width = cropW;
  canvas.height = cropH;

  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  try {
    ctx.drawImage(screenshotImg.value, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
    return canvas.toDataURL("image/png");
  } catch (err) {
    console.error("Cropping failed:", err);
    return null;
  }
};

// Actions
const copySelection = async (): Promise<void> => {
  const croppedDataUrl = getCroppedDataUrl();
  if (!croppedDataUrl) return;

  const res = await window.electronAPI.copyScreenshot(croppedDataUrl);
  if (res.success) {
    window.electronAPI.closeOverlay();
  }
};

const saveSelection = async (): Promise<void> => {
  const croppedDataUrl = getCroppedDataUrl();
  if (!croppedDataUrl) return;

  window.electronAPI.closeOverlay();
  await window.electronAPI.saveScreenshot(croppedDataUrl);
};

const saveToHistoryAction = async (): Promise<void> => {
  const croppedDataUrl = getCroppedDataUrl();
  if (!croppedDataUrl) return;

  const res = await window.electronAPI.saveToHistory(croppedDataUrl);
  if (res.success) {
    window.electronAPI.closeOverlay();
  }
};

const cancelSelection = (): void => {
  window.electronAPI.closeOverlay();
};

// Document Drag / Selection Listeners
const handleMouseDown = (e: MouseEvent): void => {
  // Prevent starting a selection if clicking selection controls, toolbar, or AI drawer
  const target = e.target as HTMLElement;
  if (
    target.closest("#selection-box") ||
    target.closest(".crop-toolbar") ||
    target.closest(".ai-drawer")
  ) {
    return;
  }

  isDragging.value = true;
  startX = e.clientX;
  startY = e.clientY;

  // Reset and hide box initially
  selectionBox.value.visible = false;
  maskVisible.value = true;
};

const handleMouseMove = (e: MouseEvent): void => {
  if (isDragging.value) {
    const currentX = e.clientX;
    const currentY = e.clientY;

    const w = Math.abs(currentX - startX);
    const h = Math.abs(currentY - startY);

    // Filter tiny clicks to prevent accidental trigger
    if (w > 6 || h > 6) {
      maskVisible.value = false;
      selectionBox.value.visible = true;

      const left = Math.min(startX, currentX);
      const top = Math.min(startY, currentY);

      selectionBox.value.left = left;
      selectionBox.value.top = top;
      selectionBox.value.width = w;
      selectionBox.value.height = h;

      adjustToolbarPosition();
    }
  } else if (isResizing.value) {
    const dx = e.clientX - initialRect.startX;
    const dy = e.clientY - initialRect.startY;

    let newLeft = initialRect.left;
    let newTop = initialRect.top;
    let newWidth = initialRect.width;
    let newHeight = initialRect.height;

    // Boundary changes depending on anchor
    if (resizeHandle.includes("l")) {
      newLeft = initialRect.left + dx;
      newWidth = initialRect.width - dx;
    }
    if (resizeHandle.includes("r")) {
      newWidth = initialRect.width + dx;
    }
    if (resizeHandle.includes("t")) {
      newTop = initialRect.top + dy;
      newHeight = initialRect.height - dy;
    }
    if (resizeHandle.includes("b")) {
      newHeight = initialRect.height + dy;
    }

    // Impose minimum constraints to avoid inversion bugs
    if (newWidth > 15) {
      selectionBox.value.left = newLeft;
      selectionBox.value.width = newWidth;
    }
    if (newHeight > 15) {
      selectionBox.value.top = newTop;
      selectionBox.value.height = newHeight;
    }

    adjustToolbarPosition();
  } else if (isMoving.value) {
    const dx = e.clientX - moveStart.startX;
    const dy = e.clientY - moveStart.startY;

    let newLeft = moveStart.left + dx;
    let newTop = moveStart.top + dy;

    // Viewport constraints
    const maxLeft = window.innerWidth - selectionBox.value.width;
    const maxTop = window.innerHeight - selectionBox.value.height;

    selectionBox.value.left = Math.max(0, Math.min(maxLeft, newLeft));
    selectionBox.value.top = Math.max(0, Math.min(maxTop, newTop));

    adjustToolbarPosition();
  }
};

const handleMouseUp = (): void => {
  if (isDragging.value) {
    isDragging.value = false;
    if (selectionBox.value.visible) {
      adjustToolbarPosition();
    } else {
      // Restore initial backdrop
      maskVisible.value = true;
    }
  }
  if (isResizing.value) {
    isResizing.value = false;
    resizeHandle = "";
  }
  if (isMoving.value) {
    isMoving.value = false;
  }
  updateCroppedPreview();
};

// Selection Box Repositioning (Drag entire box)
const startMove = (e: MouseEvent): void => {
  const target = e.target as HTMLElement;
  if (target.classList.contains("handle") || target.closest(".crop-toolbar")) {
    return;
  }
  isMoving.value = true;
  moveStart = {
    left: selectionBox.value.left,
    top: selectionBox.value.top,
    startX: e.clientX,
    startY: e.clientY,
  };
  e.stopPropagation();
};

// Corner Resize Anchor Mouse Down Listeners
const startResize = (e: MouseEvent, handle: string): void => {
  e.stopPropagation();
  isResizing.value = true;
  resizeHandle = handle;
  initialRect = {
    left: selectionBox.value.left,
    top: selectionBox.value.top,
    width: selectionBox.value.width,
    height: selectionBox.value.height,
    startX: e.clientX,
    startY: e.clientY,
  };
};

const handleKeyDown = (e: KeyboardEvent): void => {
  if (e.key === "Escape") {
    if (aiDrawerOpen.value) {
      aiDrawerOpen.value = false;
    } else {
      cancelSelection();
    }
  } else if (e.key === "Enter") {
    if (selectionBox.value.visible) {
      copySelection();
    }
  } else if (e.key === "s" && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    if (selectionBox.value.visible) {
      saveSelection();
    }
  }
};

onMounted(() => {
  unsubscribeScreenshot = window.electronAPI.onScreenshotCaptured((data: ScreenshotData) => {
    screenshotData.value = data;
    if (data.isFullscreen || data.openAiDrawer) {
      selectionBox.value = {
        left: 0,
        top: 0,
        width: data.width,
        height: data.height,
        visible: true,
      };
      adjustToolbarPosition();
      aiDrawerOpen.value = true;
      croppedPreviewUrl.value = data.dataUrl;
      loadConfigData();
    }
  });

  // Register document/window level event listeners
  document.addEventListener("mousedown", handleMouseDown);
  document.addEventListener("mousemove", handleMouseMove);
  document.addEventListener("mouseup", handleMouseUp);
  window.addEventListener("keydown", handleKeyDown);
});

onUnmounted(() => {
  if (unsubscribeScreenshot) {
    unsubscribeScreenshot();
  }
  document.removeEventListener("mousedown", handleMouseDown);
  document.removeEventListener("mousemove", handleMouseMove);
  document.removeEventListener("mouseup", handleMouseUp);
  window.removeEventListener("keydown", handleKeyDown);
});
</script>

<template>
  <div id="overlay-container">
    <!-- Base Screenshot -->
    <img
      v-if="screenshotData"
      id="screenshot-img"
      ref="screenshotImg"
      :src="screenshotData.dataUrl"
      alt="Background Screenshot"
      draggable="false"
    />

    <!-- Dark Mask before drag -->
    <div v-if="maskVisible" id="mask"></div>

    <!-- Selection Area Crop Box -->
    <div
      v-show="selectionBox.visible"
      id="selection-box"
      :style="{
        left: selectionBox.left + 'px',
        top: selectionBox.top + 'px',
        width: selectionBox.width + 'px',
        height: selectionBox.height + 'px',
      }"
      @mousedown="startMove"
    >
      <!-- Resize Corners -->
      <div class="handle tl" @mousedown="startResize($event, 'tl')"></div>
      <div class="handle tr" @mousedown="startResize($event, 'tr')"></div>
      <div class="handle bl" @mousedown="startResize($event, 'bl')"></div>
      <div class="handle br" @mousedown="startResize($event, 'br')"></div>

      <!-- Live Dimension HUD -->
      <div class="dimension-pill">
        <span>{{ Math.round(selectionBox.width) }} × {{ Math.round(selectionBox.height) }}</span>
      </div>

      <!-- Action Floating Toolbar -->
      <div ref="cropToolbarRef" class="crop-toolbar" :style="toolbarStyle">
        <button
          class="toolbar-btn primary"
          title="Copy to Clipboard (Enter)"
          @click="copySelection"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.5"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
          </svg>
          Copy
        </button>

        <button class="toolbar-btn secondary" title="Save to Disk" @click="saveSelection">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.5"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path>
            <polyline points="17 21 17 13 7 13 7 21"></polyline>
            <polyline points="7 3 7 8 15 8"></polyline>
          </svg>
          Save to Disk
        </button>

        <button class="toolbar-btn history-save" title="Save to History Log" @click="saveToHistoryAction">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.5"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path>
          </svg>
          Save
        </button>

        <button
          class="toolbar-btn ai"
          title="Smart AI Tasks"
          @click="toggleAiDrawer"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.5"
            stroke-linecap="round"
            stroke-linejoin="round"
            class="sparkles-icon"
          >
            <path
              d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364-6.364l-.707.707M6.343 17.657l-.707.707m0-12.728l.707.707m11.314 11.314l.707.707M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z"
            />
          </svg>
          AI Magic
        </button>

        <div class="divider"></div>

        <button class="toolbar-btn danger" title="Cancel (Esc)" @click="cancelSelection">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.5"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </button>
      </div>
    </div>

    <!-- AI Drawer (Slides from the right) -->
    <div class="ai-drawer" :class="{ open: aiDrawerOpen }">
      <div class="drawer-header">
        <div class="drawer-title">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            width="18"
            height="18"
            class="sparkles-icon"
          >
            <path
              d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364-6.364l-.707.707M6.343 17.657l-.707.707m0-12.728l.707.707m11.314 11.314l.707.707M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z"
            />
          </svg>
          <span>Smart AI Assistant</span>
        </div>
        <div class="drawer-controls">
          <button
            class="icon-btn"
            :class="{ active: showHistoryPanel }"
            title="View History"
            @click="toggleHistoryPanel"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              width="15"
              height="15"
            >
              <path d="M12 8v4l3 3"></path>
              <circle cx="12" cy="12" r="9"></circle>
            </svg>
          </button>
          <button
            class="icon-btn"
            :class="{ active: showSettingsPanel }"
            title="AI Settings"
            @click="showSettingsPanel = !showSettingsPanel; if (showSettingsPanel) showHistoryPanel = false;"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              width="15"
              height="15"
            >
              <circle cx="12" cy="12" r="3"></circle>
              <path
                d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
              ></path>
            </svg>
          </button>
          <button class="icon-btn close" title="Close Panel" @click="closePanel">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              width="15"
              height="15"
            >
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        </div>
      </div>

      <div class="drawer-body">
        <!-- Settings Panel -->
        <div v-if="showSettingsPanel" class="settings-panel">
          <!-- Tab 1: General Settings (Tasks Configuration) -->
          <template v-if="activeSettingsTab === 'general'">
            <div class="providers-manager-header">
              <span class="section-title" style="border: none; padding-bottom: 0;">LLM Providers</span>
              <button class="manage-providers-btn" @click="openProvidersList">
                Manage Providers
              </button>
            </div>

          <div class="tasks-section-header">
            <span class="section-title" style="border: none; padding-bottom: 0;">Task Models & Prompts</span>
            <button class="btn-add-task" @click="addCustomTask">
              + Add Task
            </button>
          </div>

          <div class="task-accordion-list">
            <div
              v-for="taskKey in Object.keys(config.tasks)"
              :key="taskKey"
              class="task-setting-card accordion-item"
              :class="{ expanded: openTaskKey === taskKey }"
            >
              <div class="accordion-header" @click="toggleTaskAccordion(taskKey)">
                <div class="accordion-header-title-row">
                  <span class="task-setting-header">{{ getTaskLabel(taskKey) }}</span>
                  <span v-if="!isDefaultTask(taskKey)" class="custom-badge">Custom</span>
                </div>
                <div class="accordion-header-actions">
                  <button
                    v-if="!isDefaultTask(taskKey)"
                    class="btn-delete-task"
                    title="Delete Task"
                    @click.stop="deleteCustomTask(taskKey)"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="12" height="12">
                      <polyline points="3 6 5 6 21 6"></polyline>
                      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                    </svg>
                  </button>
                  <span class="chevron-icon">
                    <svg v-if="openTaskKey === taskKey" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="12" height="12">
                      <polyline points="18 15 12 9 6 15"></polyline>
                    </svg>
                    <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="12" height="12">
                      <polyline points="6 9 12 15 18 9"></polyline>
                    </svg>
                  </span>
                </div>
              </div>

              <!-- Accordion Content -->
              <div v-if="openTaskKey === taskKey" class="accordion-content">
                <!-- Task Name / Label input (Only for custom tasks) -->
                <div v-if="!isDefaultTask(taskKey)" class="form-group">
                  <label>Task Name</label>
                  <input
                    v-model="config.tasks[taskKey].label"
                    type="text"
                    placeholder="e.g. Translate to Spanish"
                    class="settings-input"
                  />
                </div>

                <!-- Task Description input (Only for custom tasks) -->
                <div v-if="!isDefaultTask(taskKey)" class="form-group">
                  <label>Description</label>
                  <input
                    v-model="config.tasks[taskKey].desc"
                    type="text"
                    placeholder="e.g. Translate text to Spanish"
                    class="settings-input"
                  />
                </div>

                <div class="form-group-row">
                  <div class="form-group" style="flex: 1;">
                    <label>Provider</label>
                    <select
                      v-model="config.tasks[taskKey].providerId"
                      class="settings-select"
                      @change="onProviderChange(taskKey)"
                    >
                      <option
                        v-for="prov in config.providers"
                        :key="prov.id"
                        :value="prov.id"
                      >
                        {{ prov.name }}
                      </option>
                    </select>
                  </div>

                  <div class="form-group" style="flex: 1.2;">
                    <label>Model</label>
                    <select v-model="config.tasks[taskKey].model" class="settings-select">
                      <option
                        v-for="model in getModelsForProvider(config.tasks[taskKey].providerId)"
                        :key="model"
                        :value="model"
                      >
                        {{ model }}
                      </option>
                    </select>
                  </div>
                </div>

                <div class="form-group">
                  <label>Prompt</label>
                  <textarea
                    v-model="config.tasks[taskKey].prompt"
                    rows="3"
                    class="settings-textarea"
                  ></textarea>
                </div>
              </div>
            </div>
          </div>

          <div class="settings-actions">
            <button class="btn-save" @click="saveSettings">Save Settings</button>
            <button class="btn-cancel" @click="showSettingsPanel = false">Back to Actions</button>
          </div>
          </template>

          <!-- Tab 2: Providers List Screen -->
          <template v-else-if="activeSettingsTab === 'providers'">
            <div class="providers-list-header">
              <div class="providers-title-row">
                <button class="back-btn" @click="closeProvidersList">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="14" height="14">
                    <line x1="19" y1="12" x2="5" y2="12"></line>
                    <polyline points="12 19 5 12 12 5"></polyline>
                  </svg>
                </button>
                <span class="section-title" style="border: none; padding-bottom: 0;">LLM Providers</span>
              </div>
              <button class="btn-add-provider" @click="openAddProvider">
                + Add
              </button>
            </div>

            <!-- Feedback inline message -->
            <div v-if="feedbackMsg" class="feedback-msg" :class="feedbackType">
              {{ feedbackMsg }}
            </div>

            <div class="providers-cards-list">
              <div
                v-for="prov in config.providers"
                :key="prov.id"
                class="provider-card"
              >
                <div class="provider-info-col">
                  <div class="provider-card-name">{{ prov.name }}</div>
                  <div class="provider-card-url">{{ prov.baseUrl }}</div>
                  <div class="provider-card-models">
                    {{ prov.models && prov.models.length ? prov.models.join(', ') : 'No models' }}
                  </div>
                </div>
                <div class="provider-actions-col">
                  <button class="icon-action-btn edit" title="Edit Provider" @click="openEditProvider(prov)">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="14" height="14">
                      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                      <path d="M18.5 2.5a2.121 2.121 0 1 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
                    </svg>
                  </button>
                  <button
                    class="icon-action-btn delete"
                    :disabled="config.providers.length <= 1"
                    title="Delete Provider"
                    @click="deleteProvider(prov.id)"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="14" height="14">
                      <polyline points="3 6 5 6 21 6"></polyline>
                      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                      <line x1="10" y1="11" x2="10" y2="17"></line>
                      <line x1="14" y1="11" x2="14" y2="17"></line>
                    </svg>
                  </button>
                </div>
              </div>
            </div>
          </template>

          <!-- Tab 3: Add/Edit Provider Screen -->
          <template v-else-if="activeSettingsTab === 'edit-provider' && editingProvider">
            <div class="edit-provider-header">
              <span class="section-title" style="border: none; padding-bottom: 0;">
                {{ editingProvider.id ? 'Edit Provider' : 'Add Provider' }}
              </span>
            </div>

            <!-- Feedback inline message -->
            <div v-if="feedbackMsg" class="feedback-msg" :class="feedbackType">
              {{ feedbackMsg }}
            </div>

            <div class="provider-form">
              <div class="form-group">
                <label>Name</label>
                <input
                  v-model="editingProvider.name"
                  type="text"
                  placeholder="e.g. OpenAI"
                  class="settings-input"
                />
              </div>

              <div class="form-group">
                <label>Base URL</label>
                <input
                  v-model="editingProvider.baseUrl"
                  type="text"
                  placeholder="e.g. https://api.openai.com/v1"
                  class="settings-input"
                />
              </div>

              <div class="form-group">
                <label>API Key (Optional)</label>
                <div class="input-with-action">
                  <input
                    v-model="editingProvider.apiKey"
                    :type="showApiKey ? 'text' : 'password'"
                    placeholder="Optional"
                    class="settings-input"
                  />
                  <button class="toggle-visibility-btn" @click="showApiKey = !showApiKey">
                    {{ showApiKey ? "Hide" : "Show" }}
                  </button>
                </div>
              </div>

              <div class="form-group">
                <label>Organization ID (Optional)</label>
                <input
                  v-model="editingProvider.organizationId"
                  type="text"
                  placeholder="Optional"
                  class="settings-input"
                />
              </div>

              <div class="form-group">
                <label>Models</label>
                <div class="models-edit-list">
                  <div
                    v-for="(model, idx) in editingProvider.models"
                    :key="idx"
                    class="model-row-item"
                  >
                    <input
                      v-model="editingProvider.models[idx]"
                      type="text"
                      placeholder="e.g. gpt-4o"
                      class="settings-input model-input-field"
                    />
                    <button
                      class="btn-delete-model-row"
                      :disabled="editingProvider.models.length <= 1"
                      @click="deleteModelRow(idx)"
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="12" height="12">
                        <polyline points="3 6 5 6 21 6"></polyline>
                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                      </svg>
                    </button>
                  </div>
                </div>
                <button class="btn-add-model-row" @click="addModelRow">
                  + Add model
                </button>
              </div>

              <div class="provider-form-actions">
                <button class="btn-test-provider" @click="testProvider">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" width="11" height="11" style="margin-right: 4px;">
                    <polyline points="20 6 9 17 4 12"></polyline>
                  </svg>
                  Test
                </button>
                <div class="right-actions">
                  <button class="btn-cancel-provider" @click="activeSettingsTab = 'providers'">
                    Cancel
                  </button>
                  <button class="btn-save-provider" @click="saveProvider">
                    Save
                  </button>
                </div>
              </div>
            </div>
          </template>
        </div>

        <!-- History Panel -->
        <div v-else-if="showHistoryPanel" class="history-panel">
          <div class="panel-section-header">
            <span class="panel-section-title">History Logs ({{ historyEntries.length }})</span>
          </div>

          <div v-if="historyEntries.length === 0" class="drawer-empty-history">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" width="36" height="36">
              <circle cx="12" cy="12" r="9"></circle>
              <path d="M12 8v4l3 3"></path>
            </svg>
            <p>No history yet</p>
          </div>

          <div v-else class="drawer-history-list">
            <div
              v-for="item in historyEntries"
              :key="item.id"
              class="drawer-history-card"
              :class="{ expanded: openHistoryItemKey === item.id }"
            >
              <div class="drawer-history-item-header" @click="openHistoryItemKey = openHistoryItemKey === item.id ? null : item.id">
                <div class="drawer-history-header-left">
                  <div class="drawer-history-thumb">
                    <img v-if="imageCache[item.screenshot_path]" :src="imageCache[item.screenshot_path]" />
                    <div v-else class="thumb-loader"></div>
                  </div>
                  <div class="drawer-history-meta">
                    <span class="drawer-history-task">{{ getTaskLabel(item.task_type) }}</span>
                    <span class="drawer-history-date">{{ new Date(item.created_at).toLocaleString() }}</span>
                  </div>
                </div>
                <div class="drawer-history-header-right">
                  <span class="chevron-icon">
                    <svg v-if="openHistoryItemKey === item.id" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="12" height="12">
                      <polyline points="18 15 12 9 6 15"></polyline>
                    </svg>
                    <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="12" height="12">
                      <polyline points="6 9 12 15 18 9"></polyline>
                    </svg>
                  </span>
                </div>
              </div>

              <!-- Expanded content -->
              <div v-if="openHistoryItemKey === item.id" class="drawer-history-item-content">
                <div class="drawer-history-section">
                  <span class="label">Prompt</span>
                  <p class="text">{{ item.prompt }}</p>
                </div>
                
                <div class="drawer-history-section">
                  <div class="response-header">
                    <span class="label">AI Response</span>
                    <div class="actions">
                      <button class="btn-copy-response" @click="copyHistoryResponse(item.response)">Copy</button>
                      <button class="btn-delete-response" @click="deleteHistoryItem(item.id)">Delete</button>
                    </div>
                  </div>
                  <pre class="text response">{{ item.response }}</pre>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- AI Tasks Panel -->
        <div v-else class="tasks-panel">
          <div class="screenshot-preview-box">
            <img v-if="croppedPreviewUrl" :src="croppedPreviewUrl" class="cropped-preview-img" />
            <div v-else class="preview-placeholder">Please select an area first</div>
          </div>

          <!-- API Key Warning -->
          <div v-if="missingApiKeys" class="api-warning">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              width="16"
              height="16"
              class="warning-icon"
            >
              <path
                d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"
              ></path>
              <line x1="12" y1="9" x2="12" y2="13"></line>
              <line x1="12" y1="17" x2="12.01" y2="17"></line>
            </svg>
            <div class="warning-text">
              API Key is missing for one or more configured task providers. Click the gear icon above to configure it.
            </div>
          </div>

          <div class="task-grid">
            <button
              v-for="(task, key) in computedTaskList"
              :key="key"
              class="task-card"
              :disabled="isTaskDisabled(key)"
              @click="runTask(key)"
            >
              <!-- eslint-disable-next-line vue/no-v-html -->
              <div class="task-icon" v-html="task.icon"></div>
              <div class="task-info">
                <div class="task-name">{{ task.label }}</div>
                <div class="task-desc">{{ task.desc }}</div>
              </div>
            </button>
          </div>

          <!-- Loading state -->
          <div v-if="loading" class="ai-loading-container">
            <div class="loader-ring"></div>
            <div class="loading-status">{{ loadingStatus }}</div>
          </div>

          <!-- Result output -->
          <div v-if="result" class="result-container">
            <div class="result-header">
              <span>Analysis Result</span>
              <button class="copy-result-btn" @click="copyResult">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  width="12"
                  height="12"
                >
                  <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                </svg>
                Copy
              </button>
            </div>
            <div class="result-content-wrapper">
              <pre class="result-text">{{ result }}</pre>
            </div>
          </div>
          <div v-if="taskError" class="task-error-container">
            <div class="error-title">Error</div>
            <div class="error-msg">{{ taskError }}</div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
@import url("https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;500;600;700&display=swap");

#overlay-container {
  position: relative;
  width: 100vw;
  height: 100vh;
  overflow: hidden;
  font-family: "Outfit", sans-serif;
  user-select: none;
}

#screenshot-img {
  width: 100%;
  height: 100%;
  object-fit: fill;
  position: absolute;
  top: 0;
  left: 0;
  pointer-events: none;
  z-index: 1;
}

/* Semi-transparent dark mask covering the screen */
#mask {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background: rgba(10, 8, 16, 0.45);
  cursor: crosshair;
  z-index: 5;
}

/* Selection Box with inverted box shadow to darken surroundings */
#selection-box {
  position: absolute;
  border: 2px solid #00d2ff;
  box-shadow:
    0 0 15px rgba(0, 210, 255, 0.3),
    0 0 0 99999px rgba(10, 8, 16, 0.55);
  z-index: 10;
  cursor: move;
  box-sizing: border-box;
  display: block;
  animation: border-pulse 2s infinite alternate;
}

@keyframes border-pulse {
  0% {
    border-color: #00d2ff;
    box-shadow:
      0 0 10px rgba(0, 210, 255, 0.3),
      0 0 0 99999px rgba(10, 8, 16, 0.55);
  }
  100% {
    border-color: #9d4edd;
    box-shadow:
      0 0 18px rgba(157, 78, 221, 0.4),
      0 0 0 99999px rgba(10, 8, 16, 0.55);
  }
}

/* Resize Handles */
.handle {
  width: 12px;
  height: 12px;
  background: #ffffff;
  border: 2px solid #00d2ff;
  border-radius: 50%;
  position: absolute;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.4);
  z-index: 15;
  transition:
    transform 0.15s ease,
    background-color 0.15s ease;
}

.handle:hover {
  transform: scale(1.3);
  background: #00d2ff;
}

.handle.tl {
  top: -6px;
  left: -6px;
  cursor: nwse-resize;
}
.handle.tr {
  top: -6px;
  right: -6px;
  cursor: nesw-resize;
}
.handle.bl {
  bottom: -6px;
  left: -6px;
  cursor: nesw-resize;
}
.handle.br {
  bottom: -6px;
  right: -6px;
  cursor: nwse-resize;
}

/* Dynamic Size Indicator Bubble */
.dimension-pill {
  position: absolute;
  top: -34px;
  left: 0;
  background: rgba(14, 12, 22, 0.85);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  border: 1px solid rgba(255, 255, 255, 0.1);
  padding: 4px 10px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 600;
  color: #00d2ff;
  box-shadow: 0 4px 10px rgba(0, 0, 0, 0.3);
  pointer-events: none;
  white-space: nowrap;
  z-index: 12;
}

/* Floating Actions Toolbar */
.crop-toolbar {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px;
  background: rgba(14, 12, 22, 0.85);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 10px;
  box-shadow:
    0 8px 32px rgba(0, 0, 0, 0.5),
    inset 0 1px 0 rgba(255, 255, 255, 0.1);
  z-index: 30;
  pointer-events: auto;
  opacity: 0;
  white-space: nowrap;
  width: max-content;
  transform: translateX(-50%) translateY(10px);
  animation: slideInToolbar 0.25s cubic-bezier(0.16, 1, 0.3, 1) forwards;
}

@keyframes slideInToolbar {
  to {
    opacity: 1;
    transform: translateX(-50%) translateY(0);
  }
}

.toolbar-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  background: transparent;
  border: none;
  font-family: "Outfit", sans-serif;
  font-size: 12px;
  font-weight: 600;
  color: #d1d5db;
  padding: 6px 12px;
  border-radius: 6px;
  cursor: pointer;
  white-space: nowrap;
  flex-shrink: 0;
  transition: all 0.2s ease;
}

.toolbar-btn svg {
  width: 14px;
  height: 14px;
  flex-shrink: 0;
}

/* Confirm / Copy */
.toolbar-btn.primary {
  background: #00d2ff;
  color: #0e0c16;
}

.toolbar-btn.primary:hover {
  background: #ffffff;
  box-shadow: 0 0 10px rgba(0, 210, 255, 0.4);
}

/* Save button */
.toolbar-btn.secondary {
  background: #08d808;
  color: #0e0c16;
}
.toolbar-btn.secondary:hover {
  background: #ffffff;
  box-shadow: 0 0 10px rgba(60, 255, 0, 0.4);
}

/* Save to History button */
.toolbar-btn.history-save {
  background: #107fff;
  color: #ffffff;
}
.toolbar-btn.history-save:hover {
  background: #ffffff;
  color: #0e0c16;
  box-shadow: 0 0 10px rgba(43, 135, 255, 0.5);
}

/* Close/Cancel */
.toolbar-btn.danger {
  color: #ff4d4d;
  padding: 6px 8px;
}

.toolbar-btn.danger:hover {
  background: rgba(255, 77, 77, 0.15);
  color: #ff6666;
}

.divider {
  width: 1px;
  height: 16px;
  background: rgba(255, 255, 255, 0.12);
  margin: 0 2px;
}

/* AI Magic Button Styles */
.toolbar-btn.ai {
  background: linear-gradient(135deg, #7b2cbf, #9d4edd);
  color: #ffffff;
  position: relative;
  overflow: hidden;
  box-shadow: 0 4px 10px rgba(157, 78, 221, 0.3);
  min-width: 100px;
}

.toolbar-btn.ai:hover {
  background: linear-gradient(135deg, #9d4edd, #c77dff);
  box-shadow: 0 0 15px rgba(157, 78, 221, 0.6);
  transform: translateY(-1px);
}

.toolbar-btn.ai:active {
  transform: translateY(0);
}

.sparkles-icon {
  animation: rotate-sparkles 4s linear infinite;
}

@keyframes rotate-sparkles {
  0% {
    transform: rotate(0deg);
  }
  100% {
    transform: rotate(360deg);
  }
}

/* AI Drawer (Right side sliding panel) */
.ai-drawer {
  position: absolute;
  top: 0;
  right: -420px;
  width: 400px;
  height: 100vh;
  background: rgba(14, 12, 22, 0.85);
  backdrop-filter: blur(24px);
  -webkit-backdrop-filter: blur(24px);
  border-left: 1px solid rgba(255, 255, 255, 0.08);
  box-shadow: -10px 0 40px rgba(0, 0, 0, 0.6);
  z-index: 100;
  transition: right 0.4s cubic-bezier(0.16, 1, 0.3, 1);
  display: flex;
  flex-direction: column;
  color: #f8f9fa;
}

.ai-drawer.open {
  right: 0;
}

/* Header */
.drawer-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px 20px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}

.drawer-title {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 15px;
  font-weight: 700;
  background: linear-gradient(135deg, #00d2ff, #9d4edd);
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
}

.drawer-title svg {
  color: #9d4edd;
}

.drawer-controls {
  display: flex;
  gap: 8px;
}

.icon-btn {
  background: transparent;
  border: none;
  color: #9fa4bc;
  width: 28px;
  height: 28px;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.2s ease;
}

.icon-btn:hover {
  background: rgba(255, 255, 255, 0.08);
  color: #f8f9fa;
}

.icon-btn.active {
  color: #00d2ff;
  background: rgba(0, 210, 255, 0.1);
}

.icon-btn.close:hover {
  background: #ff4d4d;
  color: #ffffff;
}

/* Body and Scrollbars */
.drawer-body {
  flex: 1;
  overflow-y: auto;
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.drawer-body::-webkit-scrollbar {
  width: 6px;
}

.drawer-body::-webkit-scrollbar-track {
  background: transparent;
}

.drawer-body::-webkit-scrollbar-thumb {
  background: rgba(255, 255, 255, 0.1);
  border-radius: 3px;
}

.drawer-body::-webkit-scrollbar-thumb:hover {
  background: rgba(255, 255, 255, 0.2);
}

/* Screenshot Preview */
.screenshot-preview-box {
  width: 100%;
  max-height: 120px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 10px;
  overflow: hidden;
  background: rgba(14, 12, 22, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: inset 0 2px 8px rgba(0, 0, 0, 0.4);
}

.cropped-preview-img {
  max-width: 100%;
  max-height: 120px;
  object-fit: contain;
}

.preview-placeholder {
  font-size: 11px;
  color: #9fa4bc;
  padding: 20px;
  text-align: center;
}

/* API Warning Banner */
.api-warning {
  display: flex;
  gap: 10px;
  padding: 12px;
  background: rgba(255, 179, 0, 0.1);
  border: 1px solid rgba(255, 179, 0, 0.25);
  border-radius: 8px;
  color: #ffb300;
  font-size: 12px;
  line-height: 1.4;
}

.warning-icon {
  flex-shrink: 0;
  margin-top: 1px;
}

/* Task Cards Grid */
.task-grid {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.task-card {
  display: flex;
  align-items: center;
  gap: 14px;
  background: rgba(22, 19, 36, 0.45);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 10px;
  padding: 12px 16px;
  text-align: left;
  cursor: pointer;
  color: #f8f9fa;
  font-family: "Outfit", sans-serif;
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  width: 100%;
}

.task-card:hover:not(:disabled) {
  background: rgba(30, 26, 48, 0.7);
  border-color: rgba(157, 78, 221, 0.4);
  box-shadow: 0 4px 15px rgba(157, 78, 221, 0.15);
  transform: translateY(-1px);
}

.task-card:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.task-icon {
  background: rgba(157, 78, 221, 0.15);
  color: #c77dff;
  width: 36px;
  height: 36px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  border: 1px solid rgba(157, 78, 221, 0.2);
}

.task-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.task-name {
  font-size: 13px;
  font-weight: 600;
}

.task-desc {
  font-size: 11px;
  color: #9fa4bc;
}

/* Loading HUD inside drawer */
.ai-loading-container {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(22, 19, 36, 0.4);
  border: 1px solid rgba(255, 255, 255, 0.04);
  border-radius: 10px;
  gap: 12px;
}

.loader-ring {
  width: 32px;
  height: 32px;
  border: 3px solid rgba(157, 78, 221, 0.2);
  border-top-color: #9d4edd;
  border-radius: 50%;
  animation: spin 1s infinite linear;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.loading-status {
  font-size: 12px;
  color: #c77dff;
  text-align: center;
}

/* Result / Monospace text box */
.result-container {
  display: flex;
  flex-direction: column;
  background: rgba(10, 8, 16, 0.65);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 10px;
  overflow: hidden;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.3);
}

.result-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 12px;
  background: rgba(22, 19, 36, 0.7);
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  font-size: 11px;
  font-weight: 700;
  color: #00d2ff;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.copy-result-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 4px;
  color: #d1d5db;
  font-family: "Outfit", sans-serif;
  font-size: 10px;
  font-weight: 600;
  padding: 3px 8px;
  cursor: pointer;
  transition: all 0.2s ease;
}

.copy-result-btn:hover {
  background: #00d2ff;
  color: #0e0c16;
  border-color: #00d2ff;
}

.result-content-wrapper {
  padding: 14px;
  max-height: 250px;
  overflow-y: auto;
}

.result-text {
  font-family: "Fira Code", "Consolas", "Courier New", monospace;
  font-size: 11px;
  line-height: 1.5;
  color: #e5e7eb;
  white-space: pre-wrap;
  user-select: text;
}

/* Custom scrollbars inside result box */
.result-content-wrapper::-webkit-scrollbar {
  width: 5px;
}
.result-content-wrapper::-webkit-scrollbar-track {
  background: transparent;
}
.result-content-wrapper::-webkit-scrollbar-thumb {
  background: rgba(255, 255, 255, 0.08);
  border-radius: 2px;
}
.result-content-wrapper::-webkit-scrollbar-thumb:hover {
  background: rgba(255, 255, 255, 0.18);
}

/* Task Errors */
.task-error-container {
  padding: 12px;
  background: rgba(255, 77, 77, 0.1);
  border: 1px solid rgba(255, 77, 77, 0.25);
  border-radius: 8px;
  color: #ff6666;
}

.error-title {
  font-size: 12px;
  font-weight: 700;
  margin-bottom: 4px;
}

.error-msg {
  font-size: 11px;
  line-height: 1.4;
}

/* Settings Form Controls */
.settings-panel {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.section-title {
  font-size: 11px;
  font-weight: 700;
  color: #00d2ff;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  padding-bottom: 4px;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.form-group label {
  font-size: 11px;
  font-weight: 600;
  color: #9fa4bc;
}

.input-with-action {
  display: flex;
  gap: 8px;
}

.settings-input,
.settings-select,
.settings-textarea {
  background: rgba(14, 12, 22, 0.7);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 6px;
  color: #f8f9fa;
  font-family: "Outfit", sans-serif;
  font-size: 12px;
  padding: 6px 10px;
  outline: none;
  transition: all 0.2s ease;
  width: 100%;
}

.settings-input:focus,
.settings-select:focus,
.settings-textarea:focus {
  border-color: #00d2ff;
  box-shadow: 0 0 8px rgba(0, 210, 255, 0.25);
}

.toggle-visibility-btn {
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 6px;
  color: #9fa4bc;
  font-family: "Outfit", sans-serif;
  font-size: 11px;
  padding: 0 10px;
  cursor: pointer;
  transition: all 0.2s ease;
  flex-shrink: 0;
}

.toggle-visibility-btn:hover {
  background: rgba(255, 255, 255, 0.1);
  color: #f8f9fa;
}

.help-text {
  font-size: 10px;
  color: #6b7280;
}

.link-span {
  color: #00d2ff;
  text-decoration: underline;
  cursor: pointer;
}

.task-settings-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.task-setting-card {
  background: rgba(255, 255, 255, 0.02);
  border: 1px solid rgba(255, 255, 255, 0.04);
  border-radius: 8px;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.task-setting-card a {
  color: #00d2ff;
}

.task-setting-header {
  font-size: 11px;
  font-weight: 700;
  color: #9d4edd;
}

.model-select-wrapper {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.custom-model-input {
  font-size: 11px;
}

.settings-textarea {
  resize: vertical;
}

.settings-actions {
  display: flex;
  gap: 10px;
  margin-top: 10px;
}

.btn-save {
  flex: 1;
  background: linear-gradient(135deg, #00d2ff, #9d4edd);
  border: none;
  border-radius: 6px;
  color: white;
  font-family: "Outfit", sans-serif;
  font-size: 12px;
  font-weight: 700;
  padding: 8px;
  cursor: pointer;
  transition: all 0.2s ease;
}

.btn-save:hover {
  box-shadow: 0 4px 12px rgba(0, 210, 255, 0.35);
}

.btn-cancel {
  flex: 1;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 6px;
  color: #d1d5db;
  font-family: "Outfit", sans-serif;
  font-size: 12px;
  font-weight: 600;
  padding: 8px;
  cursor: pointer;
  transition: all 0.2s ease;
}

.btn-cancel:hover {
  background: rgba(255, 255, 255, 0.1);
}

/* Multi-provider Settings UI Styles */
.providers-manager-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 10px;
}

.manage-providers-btn {
  background: rgba(0, 210, 255, 0.1);
  border: 1px solid #00d2ff;
  color: #00d2ff;
  border-radius: 6px;
  padding: 4px 10px;
  font-size: 10px;
  font-family: "Outfit", sans-serif;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s ease;
}

.manage-providers-btn:hover {
  background: rgba(0, 210, 255, 0.2);
  box-shadow: 0 0 6px rgba(0, 210, 255, 0.2);
}

.providers-list-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  padding-bottom: 8px;
  margin-bottom: 8px;
}

.providers-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.back-btn {
  background: transparent;
  border: none;
  color: #9fa4bc;
  cursor: pointer;
  display: flex;
  align-items: center;
  padding: 4px;
  border-radius: 4px;
}

.back-btn:hover {
  color: #f8f9fa;
  background: rgba(255, 255, 255, 0.05);
}

.sub-section-title {
  font-size: 11px;
  font-weight: 700;
  color: #f8f9fa;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.btn-add-provider {
  background: #00d2ff;
  border: none;
  color: #0e0c16;
  border-radius: 6px;
  padding: 5px 10px;
  font-size: 10px;
  font-family: "Outfit", sans-serif;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.2s ease;
}

.btn-add-provider:hover {
  box-shadow: 0 0 8px rgba(0, 210, 255, 0.45);
}

.providers-cards-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-height: 480px;
  overflow-y: auto;
  padding-right: 2px;
}

.providers-cards-list::-webkit-scrollbar {
  width: 4px;
}
.providers-cards-list::-webkit-scrollbar-thumb {
  background: rgba(255, 255, 255, 0.08);
  border-radius: 2px;
}

.provider-card {
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: rgba(255, 255, 255, 0.02);
  border: 1px solid rgba(255, 255, 255, 0.05);
  border-radius: 8px;
  padding: 12px;
  transition: all 0.2s ease;
}

.provider-card:hover {
  border-color: rgba(0, 210, 255, 0.2);
  background: rgba(255, 255, 255, 0.04);
}

.provider-info-col {
  display: flex;
  flex-direction: column;
  gap: 3px;
  flex: 1;
  min-width: 0;
}

.provider-card-name {
  font-size: 12px;
  font-weight: 700;
  color: #f8f9fa;
}

.provider-card-url {
  font-size: 10px;
  color: #9fa4bc;
  word-break: break-all;
}

.provider-card-models {
  font-size: 9px;
  color: #9fa4bc;
  opacity: 0.7;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.provider-actions-col {
  display: flex;
  gap: 6px;
  margin-left: 12px;
}

.icon-action-btn {
  background: transparent;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 6px;
  padding: 6px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s ease;
  color: #9fa4bc;
}

.icon-action-btn:hover:not(:disabled) {
  color: #f8f9fa;
  background: rgba(255, 255, 255, 0.08);
}

.icon-action-btn.edit:hover {
  color: #00d2ff;
  border-color: rgba(0, 210, 255, 0.3);
}

.icon-action-btn.delete:hover:not(:disabled) {
  color: #ff4d4d;
  border-color: rgba(255, 77, 77, 0.3);
}

.icon-action-btn:disabled {
  opacity: 0.3;
  cursor: not-allowed;
}

.edit-provider-header {
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  padding-bottom: 8px;
  margin-bottom: 12px;
}

.provider-form {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.models-edit-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 180px;
  overflow-y: auto;
  padding-right: 2px;
}

.models-edit-list::-webkit-scrollbar {
  width: 4px;
}
.models-edit-list::-webkit-scrollbar-thumb {
  background: rgba(255, 255, 255, 0.08);
  border-radius: 2px;
}

.model-row-item {
  display: flex;
  gap: 6px;
}

.model-input-field {
  flex: 1;
}

.btn-delete-model-row {
  background: transparent;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 6px;
  padding: 6px;
  color: #9fa4bc;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s ease;
}

.btn-delete-model-row:hover:not(:disabled) {
  color: #ff4d4d;
  border-color: rgba(255, 77, 77, 0.3);
}

.btn-delete-model-row:disabled {
  opacity: 0.3;
  cursor: not-allowed;
}

.btn-add-model-row {
  background: rgba(255, 255, 255, 0.02);
  border: 1px dashed rgba(255, 255, 255, 0.15);
  border-radius: 6px;
  color: #9fa4bc;
  padding: 6px;
  font-size: 10px;
  font-family: "Outfit", sans-serif;
  font-weight: 600;
  cursor: pointer;
  text-align: center;
  width: 100%;
  transition: all 0.2s ease;
}

.btn-add-model-row:hover {
  background: rgba(255, 255, 255, 0.06);
  color: #f8f9fa;
  border-color: rgba(255, 255, 255, 0.35);
}

.provider-form-actions {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: 12px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  padding-top: 12px;
}

.right-actions {
  display: flex;
  gap: 6px;
}

.btn-test-provider {
  background: transparent;
  border: 1px solid #9fa4bc;
  border-radius: 6px;
  color: #9fa4bc;
  padding: 6px 12px;
  font-size: 11px;
  font-family: "Outfit", sans-serif;
  font-weight: 600;
  cursor: pointer;
  display: flex;
  align-items: center;
  transition: all 0.2s ease;
}

.btn-test-provider:hover {
  color: #f8f9fa;
  border-color: #f8f9fa;
}

.btn-cancel-provider {
  background: transparent;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 6px;
  color: #9fa4bc;
  padding: 6px 12px;
  font-size: 11px;
  font-family: "Outfit", sans-serif;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s ease;
}

.btn-cancel-provider:hover {
  background: rgba(255, 255, 255, 0.05);
  color: #f8f9fa;
}

.btn-save-provider {
  background: #00d2ff;
  border: none;
  border-radius: 6px;
  color: #0e0c16;
  padding: 6px 16px;
  font-size: 11px;
  font-family: "Outfit", sans-serif;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.2s ease;
}

.btn-save-provider:hover {
  box-shadow: 0 0 10px rgba(0, 210, 255, 0.4);
}

.form-group-row {
  display: flex;
  gap: 10px;
}

/* Feedback Messages */
.feedback-msg {
  padding: 8px 12px;
  border-radius: 6px;
  font-size: 11px;
  font-family: "Outfit", sans-serif;
  margin-bottom: 12px;
  line-height: 1.4;
}

.feedback-msg.success {
  background: rgba(75, 181, 67, 0.1);
  border: 1px solid rgba(75, 181, 67, 0.3);
  color: #4bb543;
}

.feedback-msg.error {
  background: rgba(255, 77, 77, 0.1);
  border: 1px solid rgba(255, 77, 77, 0.3);
  color: #ff6666;
}

.feedback-msg.info {
  background: rgba(0, 210, 255, 0.15);
  border: 1px solid rgba(0, 210, 255, 0.3);
  color: #00d2ff;
}

/* Accordion Tasks Settings Styles */
.tasks-section-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  padding-bottom: 3px;
  margin-top: 12px;
  margin-bottom: 8px;
}

.btn-add-task {
  background: rgba(157, 78, 221, 0.1);
  border: 1px solid #9d4edd;
  color: #9d4edd;
  border-radius: 6px;
  padding: 4px 10px;
  font-size: 10px;
  font-family: "Outfit", sans-serif;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s ease;
}

.btn-add-task:hover {
  background: rgba(157, 78, 221, 0.2);
  box-shadow: 0 0 6px rgba(157, 78, 221, 0.2);
}

.task-accordion-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.accordion-item {
  transition: all 0.2s ease;
}

.accordion-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  cursor: pointer;
  width: 100%;
}

.accordion-header-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.accordion-header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.btn-delete-task {
  background: transparent;
  border: none;
  color: #9fa4bc;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 2px;
  transition: all 0.2s ease;
}

.btn-delete-task:hover {
  color: #ff4d4d;
}

.chevron-icon {
  color: #9fa4bc;
  display: flex;
  align-items: center;
}

.custom-badge {
  background: rgba(0, 210, 255, 0.1);
  border: 1px solid rgba(0, 210, 255, 0.25);
  color: #00d2ff;
  border-radius: 4px;
  padding: 1px 4px;
  font-size: 8px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.accordion-content {
  display: flex;
  flex-direction: column;
  gap: 8px;
  border-top: 1px solid rgba(255, 255, 255, 0.05);
  padding-top: 8px;
  margin-top: 4px;
}

/* History Panel inside AI Drawer */
.history-panel {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.panel-section-header {
  margin-bottom: 12px;
  padding-bottom: 6px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}

.panel-section-title {
  font-size: 13px;
  font-weight: 700;
  color: #cbd5e0;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.drawer-empty-history {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 40px 20px;
  color: #718096;
}

.drawer-empty-history svg {
  color: rgba(255, 255, 255, 0.15);
  margin-bottom: 10px;
}

.drawer-empty-history p {
  font-size: 12px;
  font-weight: 600;
}

.drawer-history-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  overflow-y: auto;
  flex: 1;
  padding-right: 4px;
}

.drawer-history-card {
  background: rgba(255, 255, 255, 0.02);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 8px;
  overflow: hidden;
  transition: all 0.2s ease;
}

.drawer-history-card:hover {
  background: rgba(255, 255, 255, 0.04);
  border-color: rgba(255, 255, 255, 0.1);
}

.drawer-history-card.expanded {
  border-color: rgba(157, 78, 221, 0.3);
  background: rgba(255, 255, 255, 0.03);
}

.drawer-history-item-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px;
  cursor: pointer;
}

.drawer-history-header-left {
  display: flex;
  gap: 10px;
  align-items: center;
  min-width: 0;
  flex: 1;
}

.drawer-history-thumb {
  width: 36px;
  height: 36px;
  border-radius: 4px;
  overflow: hidden;
  background: rgba(0, 0, 0, 0.2);
  border: 1px solid rgba(255, 255, 255, 0.08);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.drawer-history-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.drawer-history-meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}

.drawer-history-task {
  font-size: 12px;
  font-weight: 600;
  color: #e2e8f0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.drawer-history-date {
  font-size: 9px;
  color: #718096;
  margin-top: 1px;
}

.drawer-history-header-right {
  display: flex;
  align-items: center;
  padding-left: 6px;
}

.drawer-history-item-content {
  border-top: 1px solid rgba(255, 255, 255, 0.06);
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  background: rgba(14, 12, 22, 0.25);
}

.drawer-history-section {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.drawer-history-section .label {
  font-size: 9px;
  font-weight: 700;
  color: #718096;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.drawer-history-section .text {
  font-size: 11px;
  color: #cbd5e0;
  line-height: 1.4;
}

.drawer-history-section .response-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 2px;
}

.drawer-history-section .actions {
  display: flex;
  gap: 6px;
}

.drawer-history-section .actions button {
  font-family: inherit;
  font-size: 9px;
  font-weight: 600;
  padding: 2px 6px;
  border-radius: 3px;
  cursor: pointer;
  border: none;
  transition: all 0.2s;
}

.btn-copy-response {
  background: #00d2ff;
  color: #0e0c16;
}

.btn-copy-response:hover {
  background: #ffffff;
}

.btn-delete-response {
  background: transparent;
  border: 1px solid rgba(255, 77, 77, 0.3) !important;
  color: #ff4d4d;
}

.btn-delete-response:hover {
  background: rgba(255, 77, 77, 0.1);
  border-color: #ff4d4d;
}

.drawer-history-section .text.response {
  font-family: inherit;
  font-size: 11px;
  background: rgba(0, 0, 0, 0.2);
  border: 1px solid rgba(255, 255, 255, 0.05);
  border-radius: 4px;
  padding: 8px;
  max-height: 150px;
  overflow-y: auto;
  white-space: pre-wrap;
  word-break: break-word;
}
</style>
