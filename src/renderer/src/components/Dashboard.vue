<script setup lang="ts">
import { ref, onMounted, watch } from "vue";

interface Toast {
  id: number;
  message: string;
  type: "success" | "error" | "info";
}

const selectedDelay = ref(0);
const showSettings = ref(false);
const showApiKey = ref(false);
const activeSettingsTab = ref("general");
const editingProvider = ref<any>(null);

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
    manual_crop: 'Saved Crop',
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
  showToast("New task added! Configure it below.", "success");
};

const deleteCustomTask = (taskKey: string): void => {
  if (isDefaultTask(taskKey)) return;
  const name = config.value.tasks[taskKey]?.label || "Custom Task";
  delete config.value.tasks[taskKey];
  if (openTaskKey.value === taskKey) {
    openTaskKey.value = null;
  }
  showToast(`Deleted task "${name}"`, "info");
};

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
    baseUrl: "https://api.openai.com/v1",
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
    showToast("Please enter a provider name to test.", "error");
    return;
  }
  if (!editingProvider.value.baseUrl?.trim()) {
    showToast("Please enter a base URL to test.", "error");
    return;
  }

  showToast("Testing provider connection...", "info");

  try {
    const testObj = {
      ...editingProvider.value,
      name: editingProvider.value.name.trim(),
      baseUrl: editingProvider.value.baseUrl.trim(),
      models: editingProvider.value.models.filter((m: string) => m.trim() !== "")
    };

    const res = await window.electronAPI.testProvider(JSON.parse(JSON.stringify(testObj)));
    if (res.success) {
      showToast("✓ Connection successful!", "success");
    } else {
      showToast("✗ Test failed: " + res.error, "error");
    }
  } catch (err: any) {
    showToast("✗ Connection error: " + err.message, "error");
  }
};

const saveProvider = () => {
  if (!editingProvider.value.name?.trim()) {
    showToast("Provider name is required.", "error");
    return;
  }
  if (!editingProvider.value.baseUrl?.trim()) {
    showToast("Base URL is required.", "error");
    return;
  }

  const cleanModels = editingProvider.value.models
    .map((m: string) => m.trim())
    .filter((m: string) => m !== "");

  if (cleanModels.length === 0) {
    showToast("At least one model is required.", "error");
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
  showToast("Provider saved successfully!", "success");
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

  showToast(`Deleted provider "${name}"`, "info");
};

const loadConfigData = async (): Promise<void> => {
  try {
    const loaded = await window.electronAPI.getConfig();
    config.value = loaded;
  } catch (error) {
    console.error(error);
    showToast("Failed to load settings", "error");
  }
};

const saveSettings = async (): Promise<void> => {
  try {
    const success = await window.electronAPI.saveConfig(JSON.parse(JSON.stringify(config.value)));
    if (success) {
      showToast("Settings saved successfully!", "success");
      showSettings.value = false;
    } else {
      showToast("Failed to save settings", "error");
    }
  } catch (error: any) {
    showToast("Save error: " + error.message, "error");
  }
};

const showHistory = ref(false);
const historyEntries = ref<any[]>([]);
const selectedHistoryItem = ref<any>(null);
const imageCache = ref<Record<string, string>>({});

const browseHistoryFolder = async (): Promise<void> => {
  try {
    const selected = await window.electronAPI.selectHistoryFolder();
    if (selected) {
      config.value.historyFolder = selected;
    }
  } catch (err) {
    console.error(err);
    showToast("Failed to select folder", "error");
  }
};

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
    if (data.length > 0) {
      if (!selectedHistoryItem.value || !data.some((d: any) => d.id === selectedHistoryItem.value.id)) {
        selectedHistoryItem.value = data[0];
      }
    } else {
      selectedHistoryItem.value = null;
    }
  } catch (error) {
    console.error(error);
    showToast("Failed to load history", "error");
  }
};

const deleteHistoryItem = async (id: number): Promise<void> => {
  try {
    const success = await window.electronAPI.deleteHistoryItem(id);
    if (success) {
      showToast("History entry deleted", "success");
      if (selectedHistoryItem.value?.id === id) {
        selectedHistoryItem.value = null;
      }
      await loadHistory();
    } else {
      showToast("Failed to delete entry", "error");
    }
  } catch (error: any) {
    showToast("Delete error: " + error.message, "error");
  }
};

const clearHistory = async (): Promise<void> => {
  if (!confirm("Are you sure you want to clear all history? This will also delete saved screenshot files.")) {
    return;
  }
  try {
    const success = await window.electronAPI.clearHistory();
    if (success) {
      showToast("History cleared", "success");
      selectedHistoryItem.value = null;
      historyEntries.value = [];
    } else {
      showToast("Failed to clear history", "error");
    }
  } catch (error: any) {
    showToast("Clear error: " + error.message, "error");
  }
};

const copyHistoryResponse = async (text: string): Promise<void> => {
  try {
    await navigator.clipboard.writeText(text);
    showToast("Response copied to clipboard!", "success");
  } catch (err) {
    console.error(err);
    showToast("Failed to copy response", "error");
  }
};

const downloadHistoryCrop = async (item: any): Promise<void> => {
  if (!item || !item.screenshot_path) {
    showToast("No screenshot image path found", "error");
    return;
  }
  try {
    let dataUrl = imageCache.value[item.screenshot_path];
    if (!dataUrl) {
      dataUrl = await window.electronAPI.readImageBase64(item.screenshot_path);
      if (dataUrl) {
        imageCache.value[item.screenshot_path] = dataUrl;
      }
    }
    if (!dataUrl) {
      showToast("Failed to load screenshot crop image", "error");
      return;
    }
    const res = await window.electronAPI.saveScreenshot(dataUrl);
    if (res && res.success) {
      showToast("Screenshot crop downloaded successfully!", "success");
    } else if (res && res.error) {
      showToast("Failed to save screenshot: " + res.error, "error");
    }
  } catch (err: any) {
    showToast("Save error: " + err.message, "error");
  }
};

onMounted(() => {
  loadConfigData();
});

watch(showSettings, (isOpen) => {
  if (isOpen) {
    showHistory.value = false;
    window.electronAPI.resizeWindow(650, 800);
  } else {
    if (!showHistory.value) {
      window.electronAPI.resizeWindow(380, 300);
    }
  }
});

watch(showHistory, (isOpen) => {
  if (isOpen) {
    showSettings.value = false;
    window.electronAPI.resizeWindow(650, 800);
    loadHistory();
  } else {
    if (!showSettings.value) {
      window.electronAPI.resizeWindow(380, 300);
    }
  }
});
const countdownActive = ref(false);
const countdownVal = ref(0);
const btnFullscreenDisabled = ref(false);
const toasts = ref<Toast[]>([]);

let toastIdCounter = 0;

const showToast = (message: string, type: "success" | "error" | "info" = "success"): void => {
  const id = toastIdCounter++;
  toasts.value.push({ id, message, type });

  // Auto remove after 3s
  setTimeout(() => {
    toasts.value = toasts.value.filter((t) => t.id !== id);
  }, 3000);
};

const getToastIcon = (type: "success" | "error" | "info"): string => {
  if (type === "error") {
    return `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="14" height="14">
        <circle cx="12" cy="12" r="10"></circle>
        <line x1="15" y1="9" x2="9" y2="15"></line>
        <line x1="9" y1="9" x2="15" y2="15"></line>
      </svg>
    `;
  } else if (type === "info") {
    return `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="14" height="14">
        <circle cx="12" cy="12" r="10"></circle>
        <line x1="12" y1="16" x2="12" y2="12"></line>
        <line x1="12" y1="8" x2="12.01" y2="8"></line>
      </svg>
    `;
  }
  return `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="14" height="14">
      <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
      <polyline points="22 4 12 14.01 9 11.01"></polyline>
    </svg>
  `;
};

const minimize = (): void => {
  window.electronAPI.minimizeApp();
};

const close = (): void => {
  window.electronAPI.closeApp();
};

const startCountdown = (seconds: number, callback: () => void): void => {
  countdownActive.value = true;
  countdownVal.value = seconds;

  const interval = setInterval(() => {
    countdownVal.value -= 1;
    if (countdownVal.value <= 0) {
      clearInterval(interval);
      countdownActive.value = false;
      callback();
    }
  }, 1000);
};

const triggerCrop = (): void => {
  if (selectedDelay.value === 0) {
    window.electronAPI.captureScreen();
  } else {
    startCountdown(selectedDelay.value, () => {
      window.electronAPI.captureScreen();
    });
  }
};

const triggerFullscreen = async (): Promise<void> => {
  btnFullscreenDisabled.value = true;
  showToast("Capturing fullscreen...", "info");

  try {
    const response = await window.electronAPI.captureFullscreen();
    if (response && response.success) {
      showToast("Fullscreen captured & opened in AI Assistant!", "success");
    } else if (response && response.cancelled) {
      // cancelled by user, do nothing
    } else {
      showToast(response?.error || "Failed to capture fullscreen.", "error");
    }
  } catch (err: any) {
    showToast("Capture error: " + err.message, "error");
  } finally {
    btnFullscreenDisabled.value = false;
  }
};
</script>

<template>
  <div class="dashboard-container">
    <img src="/animated-eye-transparent.gif" class="peeking-eye" alt="Peeking Eye" />
    <div class="dashboard-card">
    <!-- Frameless Titlebar -->
    <header class="title-bar">
      <div class="brand">
        <span class="brand-name">Screen Genie</span>
      </div>
      <div class="window-controls">
        <button
          id="history-btn"
          title="View History"
          class="control-btn"
          :class="{ active: showHistory }"
          @click="showHistory = !showHistory"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            width="14"
            height="14"
          >
            <path d="M12 8v4l3 3"></path>
            <circle cx="12" cy="12" r="9"></circle>
          </svg>
        </button>
        <button
          id="settings-btn"
          title="AI Settings"
          class="control-btn"
          :class="{ active: showSettings }"
          @click="showSettings = !showSettings"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            width="14"
            height="14"
          >
            <circle cx="12" cy="12" r="3"></circle>
            <path
              d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
            ></path>
          </svg>
        </button>
        <button id="minimize-btn" title="Minimize" class="control-btn" @click="minimize">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="5" y1="12" x2="19" y2="12"></line>
          </svg>
        </button>
        <button id="close-btn" title="Close" class="control-btn close" @click="close">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </button>
      </div>
    </header>

    <!-- AI Settings Overlay -->
    <div v-if="showSettings" class="settings-overlay">
      <div class="settings-header">
        <h3>AI Settings</h3>
        <button class="close-settings" @click="showSettings = false">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            width="14"
            height="14"
          >
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </button>
      </div>
      <div class="settings-body">
        <!-- Tab 1: General Settings (Tasks Configuration) -->
        <template v-if="activeSettingsTab === 'general'">
          <!-- History Log Configuration -->
          <div class="providers-manager-header" style="margin-top: 0; margin-bottom: 10px;">
            <span class="section-divider-title">History Logs</span>
          </div>
          <div class="history-settings-card" style="margin-bottom: 20px; background: rgba(255, 255, 255, 0.03); border: 1px solid rgba(255, 255, 255, 0.06); border-radius: 8px; padding: 12px;">
            <div class="form-group-toggle">
              <label class="toggle-switch-label" style="display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 500; color: #f8f9fa; cursor: pointer;">
                <input v-model="config.historyEnabled" type="checkbox" style="cursor: pointer; width: 16px; height: 16px;" />
                <span>Save Screenshots & AI Responses</span>
              </label>
            </div>
            <div v-if="config.historyEnabled" class="form-group" style="margin-top: 12px; display: flex; flex-direction: column; gap: 6px;">
              <label style="font-size: 11px; font-weight: 600; color: #a0aec0; text-transform: uppercase; letter-spacing: 0.5px;">Screenshot Save Folder</label>
              <div class="path-browse-row" style="display: flex; gap: 8px; width: 100%;">
                <input
                  v-model="config.historyFolder"
                  type="text"
                  readonly
                  class="settings-input"
                  style="flex: 1; cursor: default; background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.1); border-radius: 6px; padding: 6px 10px; font-size: 12px; color: #cbd5e0;"
                />
                <button
                  class="btn-browse-folder"
                  style="padding: 6px 12px; background: rgba(255, 255, 255, 0.08); border: 1px solid rgba(255, 255, 255, 0.12); border-radius: 6px; color: #f8f9fa; font-size: 12px; font-weight: 600; cursor: pointer; transition: all 0.2s;"
                  @click="browseHistoryFolder"
                >
                  Browse
                </button>
              </div>
            </div>
          </div>

          <div class="providers-manager-header">
            <span class="section-divider-title">LLM Providers</span>
            <button class="manage-providers-btn" @click="openProvidersList">
              Manage Providers
            </button>
          </div>

          <div class="tasks-section-header">
            <span class="section-divider-title">Task Models & Prompts</span>
            <button class="btn-add-task" @click="addCustomTask">
              + Add Task
            </button>
          </div>

          <div class="task-accordion-list">
            <div
              v-for="taskKey in Object.keys(config.tasks)"
              :key="taskKey"
              class="settings-task-card accordion-item"
              :class="{ expanded: openTaskKey === taskKey }"
            >
              <div class="accordion-header" @click="toggleTaskAccordion(taskKey)">
                <div class="accordion-header-title-row">
                  <span class="task-card-title">{{ getTaskLabel(taskKey) }}</span>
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
                    rows="2"
                    class="settings-textarea"
                  ></textarea>
                </div>
              </div>
            </div>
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
              <h4 class="sub-section-title">LLM Providers</h4>
            </div>
            <button class="btn-add-provider" @click="openAddProvider">
              + Add Provider
            </button>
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
            <h4 class="sub-section-title">
              {{ editingProvider.id ? 'Edit Provider' : 'Add Provider' }}
            </h4>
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
              <div class="key-input-container">
                <input
                  v-model="editingProvider.apiKey"
                  :type="showApiKey ? 'text' : 'password'"
                  placeholder="Optional"
                  class="settings-input"
                />
                <button class="eye-btn" @click="showApiKey = !showApiKey">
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
      <div v-if="activeSettingsTab === 'general'" class="settings-footer">
        <button class="save-settings-btn" @click="saveSettings">Save Settings</button>
      </div>
    </div>

    <!-- History Log Overlay -->
    <div v-if="showHistory" class="history-overlay">
      <div class="history-header">
        <div class="history-title-row">
          <h3>History Logs</h3>
          <span class="history-count">({{ historyEntries.length }} entries)</span>
        </div>
        <div class="history-header-actions">
          <button class="clear-all-btn" :disabled="historyEntries.length === 0" @click="clearHistory">Clear All</button>
          <button class="close-history" @click="showHistory = false">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              width="14"
              height="14"
            >
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        </div>
      </div>
      
      <div class="history-body">
        <div v-if="historyEntries.length === 0" class="empty-history">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" width="48" height="48">
            <circle cx="12" cy="12" r="9"></circle>
            <path d="M12 8v4l3 3"></path>
          </svg>
          <p>No history entries found.</p>
          <span>Run smart tasks on crops to save results in history.</span>
        </div>
        <div v-else class="history-split-pane">
          <!-- Sidebar: list of history runs -->
          <div class="history-sidebar">
            <div
              v-for="item in historyEntries"
              :key="item.id"
              class="history-list-item"
              :class="{ active: selectedHistoryItem && selectedHistoryItem.id === item.id }"
              @click="selectedHistoryItem = item"
            >
              <div class="history-item-thumbnail">
                <img v-if="imageCache[item.screenshot_path]" :src="imageCache[item.screenshot_path]" />
                <div v-else class="thumb-loader"></div>
              </div>
              <div class="history-item-meta">
                <div class="history-item-task">{{ getTaskLabel(item.task_type) }}</div>
                <div class="history-item-date">{{ new Date(item.created_at).toLocaleString() }}</div>
              </div>
              <button
                class="history-item-download-btn"
                title="Download Crop Image"
                @click.stop="downloadHistoryCrop(item)"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="12" height="12">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                  <polyline points="7 10 12 15 17 10"></polyline>
                  <line x1="12" y1="15" x2="12" y2="3"></line>
                </svg>
              </button>
            </div>
          </div>
          
          <!-- Detail View -->
          <div class="history-detail">
            <div v-if="selectedHistoryItem" class="history-detail-content">
              <div class="detail-section screenshot-sec">
                <div class="screenshot-sec-header">
                  <h4>Screenshot Crop</h4>
                  <button
                    class="download-crop-btn"
                    title="Download Screenshot Crop"
                    @click="downloadHistoryCrop(selectedHistoryItem)"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="12" height="12">
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                      <polyline points="7 10 12 15 17 10"></polyline>
                      <line x1="12" y1="15" x2="12" y2="3"></line>
                    </svg>
                    Download Crop
                  </button>
                </div>
                <div class="detail-screenshot-wrapper">
                  <img v-if="imageCache[selectedHistoryItem.screenshot_path]" :src="imageCache[selectedHistoryItem.screenshot_path]" class="detail-screenshot" />
                </div>
              </div>
              
              <div class="detail-section prompt-sec">
                <h4>Prompt</h4>
                <div class="detail-prompt-text">{{ selectedHistoryItem.prompt }}</div>
              </div>
              
              <div class="detail-section response-sec">
                <div class="response-sec-header">
                  <h4>AI Response</h4>
                  <div class="response-actions">
                    <button class="copy-btn" @click="copyHistoryResponse(selectedHistoryItem.response)">Copy</button>
                    <button class="delete-btn" @click="deleteHistoryItem(selectedHistoryItem.id)">Delete</button>
                  </div>
                </div>
                <div class="detail-response-content">
                  <pre class="detail-response-text">{{ selectedHistoryItem.response }}</pre>
                </div>
              </div>
            </div>
            <div v-else class="select-prompt">
              <p>Select a history item to view details</p>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Main Content Panel -->
    <main class="dashboard-body">
      <div class="main-action">
        <button id="btn-crop" class="glow-button" @click="triggerCrop">
          <span class="button-content">
            <svg
              class="btn-icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M21 16V8a2 2 0 0 0-2-2h-5M3 8v8a2 2 0 0 0 2 2h5"></path>
              <path d="M4 4l16 16"></path>
            </svg>
            Select Area
          </span>
          <div class="glow-effect"></div>
        </button>
      </div>

      <div class="sub-actions">
        <!-- Delay Pill Selector -->
        <div class="delay-selector">
          <span class="selector-label">Delay:</span>
          <div class="delay-options">
            <button
              v-for="delay in [0, 3, 5]"
              :key="delay"
              class="delay-opt"
              :class="{ active: selectedDelay === delay }"
              @click="selectedDelay = delay"
            >
              {{ delay }}s
            </button>
          </div>
        </div>

        <button
          id="btn-fullscreen"
          class="secondary-button"
          title="Capture Fullscreen"
          :disabled="btnFullscreenDisabled"
          @click="triggerFullscreen"
        >
          <svg
            class="btn-icon-small"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path
              d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"
            ></path>
          </svg>
          Fullscreen
        </button>
      </div>
    </main>

    <!-- Floating Timer Countdown HUD -->
    <div id="countdown-hud" :class="{ hidden: !countdownActive }">
      <div class="countdown-circle">
        <span id="countdown-number">{{ countdownVal }}</span>
      </div>
      <p class="countdown-label">Get ready...</p>
    </div>

    <!-- Slide-in Toast Notifications -->
    <div id="toast-container">
      <div v-for="toast in toasts" :key="toast.id" class="toast" :class="toast.type">
        <!-- eslint-disable-next-line vue/no-v-html -->
        <span v-html="getToastIcon(toast.type)"></span>
        <span>{{ toast.message }}</span>
      </div>
    </div>
  </div>
  </div>
</template>

<style scoped>
@import url("https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;500;600;700&display=swap");

:root {
  --bg-primary: rgba(14, 12, 22, 0.7);
  --bg-card: rgba(22, 19, 36, 0.45);
  --border-glass: rgba(255, 255, 255, 0.08);
  --border-glow: rgba(0, 210, 255, 0.15);

  --accent-cyan: #00d2ff;
  --accent-purple: #9d4edd;
  --accent-purple-glow: rgba(157, 78, 221, 0.4);
  --accent-cyan-glow: rgba(0, 210, 255, 0.4);

  --text-main: #f8f9fa;
  --text-muted: #9fa4bc;

  --transition-smooth: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
}

.dashboard-container {
  position: relative;
  width: 100vw;
  height: 100vh;
  overflow: visible;
  display: flex;
  flex-direction: column;
}

.peeking-eye {
  position: absolute;
  top: 20px;
  left: 36px;
  width: 40px;
  height: 40px;
  z-index: 10;
  pointer-events: none;
}

.dashboard-card {
  --bg-primary: rgba(14, 12, 22, 0.7);
  --bg-card: rgba(22, 19, 36, 0.45);
  --border-glass: rgba(255, 255, 255, 0.08);
  --border-glow: rgba(0, 210, 255, 0.15);
  --accent-cyan: #00d2ff;
  --accent-purple: #9d4edd;
  --accent-purple-glow: rgba(157, 78, 221, 0.4);
  --accent-cyan-glow: rgba(0, 210, 255, 0.4);
  --text-main: #f8f9fa;
  --text-muted: #9fa4bc;
  --transition-smooth: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);

  width: calc(100vw - 60px);
  height: calc(100vh - 120px);
  background: var(--bg-primary);
  margin: 55px 24px 20px 24px;
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  border: 1px solid var(--border-glass);
  border-radius: 16px;
  box-shadow:
    0 12px 20px 0 rgba(0, 0, 0, 0.3),
    inset 0 1px 0 0 rgba(255, 255, 255, 0.1);
  display: flex;
  flex-direction: column;
  position: relative;
  overflow: hidden;
  font-family: "Outfit", sans-serif;
  color: var(--text-main);
}

/* Custom Frameless Titlebar */
.title-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 16px;
  background: rgba(14, 12, 22, 0.3);
  border-bottom: 1px solid var(--border-glass);
  -webkit-app-region: drag;
}

.brand {
  display: flex;
  align-items: center;
  gap: 8px;
}

.brand-icon {
  width: 20px;
  height: 20px;
}

.brand-name {
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0.5px;
  background: linear-gradient(135deg, var(--accent-cyan), var(--accent-purple));
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
}

.window-controls {
  display: flex;
  gap: 6px;
  -webkit-app-region: no-drag;
}

.control-btn {
  background: transparent;
  border: none;
  color: var(--text-muted);
  width: 24px;
  height: 24px;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: var(--transition-smooth);
}

.control-btn svg {
  width: 14px;
  height: 14px;
}

.control-btn:hover {
  background: rgba(255, 255, 255, 0.08);
  color: var(--text-main);
}

.control-btn.close:hover {
  background: #ff4d4d;
  color: white;
}

/* Dashboard Content */
.dashboard-body {
  flex: 1;
  padding: 15px 15px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 15px;
}

/* Area Crop Main Glow Button */
.main-action {
  width: 100%;
}

.glow-button {
  width: 100%;
  height: 50px;
  position: relative;
  background: linear-gradient(135deg, var(--accent-cyan), var(--accent-purple));
  border: none;
  border-radius: 12px;
  color: white;
  font-family: "Outfit", sans-serif;
  font-size: 16px;
  font-weight: 600;
  cursor: pointer;
  overflow: hidden;
  transition: var(--transition-smooth);
  box-shadow: 0 4px 20px rgba(0, 210, 255, 0.2);
}

.button-content {
  position: relative;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
}

.btn-icon {
  width: 20px;
  height: 20px;
}

.glow-effect {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background: linear-gradient(135deg, var(--accent-purple), var(--accent-cyan));
  opacity: 0;
  z-index: 1;
  transition: var(--transition-smooth);
}

.glow-button:hover {
  transform: translateY(-2px);
  box-shadow:
    0 8px 30px var(--accent-purple-glow),
    0 0 10px var(--accent-cyan-glow);
}

.glow-button:hover .glow-effect {
  opacity: 1;
}

.glow-button:active {
  transform: translateY(0);
}

/* Sub-Actions Bar */
.sub-actions {
  display: flex;
  gap: 12px;
  align-items: center;
}

/* Delay Selection Pills */
.delay-selector {
  flex: 1;
  display: flex;
  align-items: center;
  background: var(--bg-card);
  border: 1px solid var(--border-glass);
  border-radius: 10px;
  padding: 4px;
  gap: 6px;
}

.selector-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--text-muted);
  margin-left: 8px;
}

.delay-options {
  display: flex;
  flex: 1;
  gap: 2px;
}

.delay-opt {
  flex: 1;
  background: transparent;
  border: none;
  color: var(--text-muted);
  font-family: "Outfit", sans-serif;
  font-size: 12px;
  font-weight: 600;
  padding: 6px 0;
  border-radius: 6px;
  cursor: pointer;
  transition: var(--transition-smooth);
}

.delay-opt:hover {
  color: var(--text-main);
  background: rgba(255, 255, 255, 0.05);
}

.delay-opt.active {
  background: rgba(255, 255, 255, 0.12);
  color: var(--accent-cyan);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
}

/* Secondary Actions */
.secondary-button {
  background: var(--bg-card);
  border: 1px solid var(--border-glass);
  border-radius: 10px;
  color: var(--text-main);
  font-family: "Outfit", sans-serif;
  font-size: 13px;
  font-weight: 500;
  padding: 10px 14px;
  display: flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  transition: var(--transition-smooth);
}

.btn-icon-small {
  width: 14px;
  height: 14px;
  color: var(--text-muted);
  transition: var(--transition-smooth);
}

.secondary-button:hover {
  background: rgba(255, 255, 255, 0.08);
  border-color: rgba(0, 210, 255, 0.3);
}

.secondary-button:hover .btn-icon-small {
  color: var(--accent-cyan);
}

/* Timed Screen Countdown HUD Overlay */
#countdown-hud {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background: rgba(14, 12, 22, 0.95);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  z-index: 10;
  transition: opacity 0.3s ease;
}

#countdown-hud.hidden {
  opacity: 0;
  pointer-events: none;
}

.countdown-circle {
  width: 80px;
  height: 80px;
  border-radius: 50%;
  border: 3px solid var(--accent-cyan);
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 0 20px var(--accent-cyan-glow);
  margin-bottom: 12px;
  animation: pulse 1s infinite alternate;
}

#countdown-number {
  font-size: 32px;
  font-weight: 700;
  color: var(--accent-cyan);
}

.countdown-label {
  font-size: 14px;
  color: var(--text-muted);
}

@keyframes pulse {
  0% {
    transform: scale(0.95);
    box-shadow: 0 0 10px var(--accent-cyan-glow);
  }
  100% {
    transform: scale(1.05);
    box-shadow: 0 0 25px var(--accent-cyan-glow);
  }
}

/* Toast Notifications */
#toast-container {
  position: fixed;
  bottom: 16px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 100;
  display: flex;
  flex-direction: column;
  gap: 8px;
  pointer-events: none;
}

.toast {
  background: rgba(22, 19, 36, 0.9);
  border: 1px solid var(--accent-cyan);
  padding: 8px 16px;
  border-radius: 8px;
  font-size: 12px;
  color: var(--text-main);
  box-shadow:
    0 4px 15px rgba(0, 0, 0, 0.4),
    0 0 8px var(--accent-cyan-glow);
  display: flex;
  align-items: center;
  gap: 8px;
  animation: slideUp 0.3s cubic-bezier(0.18, 0.89, 0.32, 1.28) forwards;
}

@keyframes slideUp {
  0% {
    transform: translateY(20px);
    opacity: 0;
  }
  100% {
    transform: translateY(0);
    opacity: 1;
  }
}

/* Settings Overlay */
.settings-overlay {
  position: absolute;
  top: 45px; /* Below the titlebar */
  left: 0;
  width: 100%;
  height: calc(100% - 45px);
  background: rgba(14, 12, 22, 0.95);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  z-index: 20;
  display: flex;
  flex-direction: column;
  animation: fadeIn 0.2s ease-out;
}

@keyframes fadeIn {
  from {
    opacity: 0;
    transform: translateY(5px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.settings-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 12px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}

.settings-header h3 {
  font-size: 12px;
  font-weight: 700;
  color: var(--accent-cyan);
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.close-settings {
  background: transparent;
  border: none;
  color: var(--text-muted);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: var(--transition-smooth);
}

.close-settings:hover {
  color: var(--text-main);
}

.settings-body {
  flex: 1;
  overflow-y: auto;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

/* Custom scrollbar for settings */
.settings-body::-webkit-scrollbar {
  width: 5px;
}
.settings-body::-webkit-scrollbar-track {
  background: transparent;
}
.settings-body::-webkit-scrollbar-thumb {
  background: rgba(255, 255, 255, 0.12);
  border-radius: 3px;
}
.settings-body::-webkit-scrollbar-thumb:hover {
  background: rgba(255, 255, 255, 0.25);
}

.section-divider {
  font-size: 10px;
  font-weight: 700;
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 0.5px;
  margin-top: 4px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  padding-bottom: 3px;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.form-group label {
  font-size: 10px;
  font-weight: 600;
  color: var(--text-muted);
}

.key-input-container {
  display: flex;
  gap: 4px;
}

.settings-input,
.settings-select,
.settings-textarea {
  background: rgba(14, 12, 22, 0.7);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 6px;
  color: var(--text-main);
  font-family: "Outfit", sans-serif;
  font-size: 11px;
  padding: 5px 8px;
  outline: none;
  transition: var(--transition-smooth);
}

.settings-input:focus,
.settings-select:focus,
.settings-textarea:focus {
  border-color: var(--accent-cyan);
  box-shadow: 0 0 6px rgba(0, 210, 255, 0.3);
}

.custom-input {
  margin-top: 3px;
  font-size: 10px;
}

.eye-btn {
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 6px;
  color: var(--text-muted);
  font-family: "Outfit", sans-serif;
  font-size: 10px;
  padding: 0 8px;
  cursor: pointer;
  transition: var(--transition-smooth);
}

.eye-btn:hover {
  background: rgba(255, 255, 255, 0.1);
  color: var(--text-main);
}

.settings-task-card {
  background: rgba(255, 255, 255, 0.02);
  border: 1px solid rgba(255, 255, 255, 0.05);
  border-radius: 8px;
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.task-card-title {
  font-size: 10px;
  font-weight: 700;
  color: var(--accent-purple);
}

.settings-textarea {
  resize: vertical;
  min-height: 40px;
}

.settings-footer {
  padding: 8px 12px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  display: flex;
  justify-content: flex-end;
}

.save-settings-btn {
  background: linear-gradient(135deg, var(--accent-cyan), var(--accent-purple));
  border: none;
  border-radius: 6px;
  color: white;
  font-family: "Outfit", sans-serif;
  font-size: 11px;
  font-weight: 700;
  padding: 6px 12px;
  cursor: pointer;
  transition: var(--transition-smooth);
}

.save-settings-btn:hover {
  transform: translateY(-1px);
  box-shadow: 0 3px 8px rgba(0, 210, 255, 0.35);
}

.control-btn.active {
  color: var(--accent-cyan);
  background: rgba(0, 210, 255, 0.1);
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
  border: 1px solid var(--accent-cyan);
  color: var(--accent-cyan);
  border-radius: 6px;
  padding: 4px 10px;
  font-size: 10px;
  font-family: "Outfit", sans-serif;
  font-weight: 600;
  cursor: pointer;
  transition: var(--transition-smooth);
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
  color: var(--text-muted);
  cursor: pointer;
  display: flex;
  align-items: center;
  padding: 4px;
  border-radius: 4px;
}

.back-btn:hover {
  color: var(--text-main);
  background: rgba(255, 255, 255, 0.05);
}

.sub-section-title {
  font-size: 11px;
  font-weight: 700;
  color: var(--text-main);
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.btn-add-provider {
  background: var(--accent-cyan);
  border: none;
  color: #0e0c16;
  border-radius: 6px;
  padding: 5px 10px;
  font-size: 10px;
  font-family: "Outfit", sans-serif;
  font-weight: 700;
  cursor: pointer;
  transition: var(--transition-smooth);
}

.btn-add-provider:hover {
  box-shadow: 0 0 8px rgba(0, 210, 255, 0.45);
}

.providers-cards-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-height: 560px;
  overflow-y: auto;
  padding-right: 2px;
}

.provider-card {
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: rgba(255, 255, 255, 0.02);
  border: 1px solid rgba(255, 255, 255, 0.05);
  border-radius: 8px;
  padding: 12px;
  transition: var(--transition-smooth);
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
  color: var(--text-main);
}

.provider-card-url {
  font-size: 10px;
  color: var(--text-muted);
  word-break: break-all;
}

.provider-card-models {
  font-size: 9px;
  color: var(--text-muted);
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
  transition: var(--transition-smooth);
  color: var(--text-muted);
}

.icon-action-btn:hover:not(:disabled) {
  color: var(--text-main);
  background: rgba(255, 255, 255, 0.08);
}

.icon-action-btn.edit:hover {
  color: var(--accent-cyan);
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
  max-height: 200px;
  overflow-y: auto;
  padding-right: 2px;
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
  color: var(--text-muted);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: var(--transition-smooth);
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
  color: var(--text-muted);
  padding: 6px;
  font-size: 10px;
  font-family: "Outfit", sans-serif;
  font-weight: 600;
  cursor: pointer;
  text-align: center;
  width: 100%;
  transition: var(--transition-smooth);
}

.btn-add-model-row:hover {
  background: rgba(255, 255, 255, 0.06);
  color: var(--text-main);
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
  border: 1px solid var(--text-muted);
  border-radius: 6px;
  color: var(--text-muted);
  padding: 6px 12px;
  font-size: 11px;
  font-family: "Outfit", sans-serif;
  font-weight: 600;
  cursor: pointer;
  display: flex;
  align-items: center;
  transition: var(--transition-smooth);
}

.btn-test-provider:hover {
  color: var(--text-main);
  border-color: var(--text-main);
}

.btn-cancel-provider {
  background: transparent;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 6px;
  color: var(--text-muted);
  padding: 6px 12px;
  font-size: 11px;
  font-family: "Outfit", sans-serif;
  font-weight: 600;
  cursor: pointer;
  transition: var(--transition-smooth);
}

.btn-cancel-provider:hover {
  background: rgba(255, 255, 255, 0.05);
  color: var(--text-main);
}

.btn-save-provider {
  background: var(--accent-cyan);
  border: none;
  border-radius: 6px;
  color: #0e0c16;
  padding: 6px 16px;
  font-size: 11px;
  font-family: "Outfit", sans-serif;
  font-weight: 700;
  cursor: pointer;
  transition: var(--transition-smooth);
}

.btn-save-provider:hover {
  box-shadow: 0 0 10px rgba(0, 210, 255, 0.4);
}

.form-group-row {
  display: flex;
  gap: 10px;
}

.section-divider-title {
  font-size: 10px;
  font-weight: 700;
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 0.5px;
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
  border: 1px solid var(--accent-purple);
  color: var(--accent-purple);
  border-radius: 6px;
  padding: 4px 10px;
  font-size: 10px;
  font-family: "Outfit", sans-serif;
  font-weight: 600;
  cursor: pointer;
  transition: var(--transition-smooth);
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
  transition: var(--transition-smooth);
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
  color: var(--text-muted);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 2px;
  transition: var(--transition-smooth);
}

.btn-delete-task:hover {
  color: #ff4d4d;
}

.chevron-icon {
  color: var(--text-muted);
  display: flex;
  align-items: center;
}

.custom-badge {
  background: rgba(0, 210, 255, 0.1);
  border: 1px solid rgba(0, 210, 255, 0.25);
  color: var(--accent-cyan);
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

/* History Log Styles */
.history-overlay {
  position: absolute;
  top: 40px; /* Below title bar */
  left: 0;
  right: 0;
  bottom: 0;
  background: #0e0c16;
  z-index: 100;
  display: flex;
  flex-direction: column;
  color: #f8f9fa;
  animation: fadeIn 0.25s cubic-bezier(0.16, 1, 0.3, 1);
}

.history-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 16px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(14, 12, 22, 0.5);
}

.history-title-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.history-title-row h3 {
  font-size: 16px;
  font-weight: 700;
  background: linear-gradient(135deg, #00d2ff, #9d4edd);
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
}

.history-count {
  font-size: 11px;
  color: #a0aec0;
}

.history-header-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.clear-all-btn {
  background: transparent;
  border: 1px solid rgba(255, 77, 77, 0.3);
  color: #ff4d4d;
  font-family: inherit;
  font-size: 11px;
  font-weight: 600;
  padding: 4px 10px;
  border-radius: 5px;
  cursor: pointer;
  transition: all 0.2s;
}

.clear-all-btn:hover:not(:disabled) {
  background: rgba(255, 77, 77, 0.1);
  border-color: #ff4d4d;
}

.clear-all-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.close-history {
  background: transparent;
  border: none;
  color: #a0aec0;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 4px;
  transition: all 0.2s;
}

.close-history:hover {
  background: rgba(255, 255, 255, 0.08);
  color: #ffffff;
}

.history-body {
  flex: 1;
  overflow: hidden;
  display: flex;
}

.empty-history {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 40px;
  color: #a0aec0;
  text-align: center;
}

.empty-history svg {
  color: rgba(255, 255, 255, 0.15);
  margin-bottom: 12px;
}

.empty-history p {
  font-size: 14px;
  font-weight: 600;
  color: #cbd5e0;
  margin-bottom: 4px;
}

.empty-history span {
  font-size: 11px;
  color: #718096;
}

.history-split-pane {
  display: flex;
  flex: 1;
  width: 100%;
  height: 100%;
}

.history-sidebar {
  width: 220px;
  border-right: 1px solid rgba(255, 255, 255, 0.06);
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  background: rgba(14, 12, 22, 0.25);
}

.history-list-item {
  display: flex;
  gap: 10px;
  padding: 10px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.04);
  cursor: pointer;
  transition: all 0.2s;
  align-items: center;
}

.history-list-item:hover {
  background: rgba(255, 255, 255, 0.03);
}

.history-list-item.active {
  background: rgba(157, 78, 221, 0.12);
  border-left: 3px solid #9d4edd;
  padding-left: 7px; /* Offset the border */
}

.history-item-thumbnail {
  width: 48px;
  height: 48px;
  border-radius: 4px;
  overflow: hidden;
  background: rgba(0, 0, 0, 0.3);
  border: 1px solid rgba(255, 255, 255, 0.08);
  display: flex;
  align-items: center;
  justify-content: center;
}

.history-item-thumbnail img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.thumb-loader {
  width: 14px;
  height: 14px;
  border: 2px solid rgba(255, 255, 255, 0.1);
  border-top-color: #9d4edd;
  border-radius: 50%;
  animation: rotate-sparkles 1s linear infinite;
}

.history-item-meta {
  flex: 1;
  min-width: 0;
}

.history-item-task {
  font-size: 11px;
  font-weight: 600;
  color: #cbd5e0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  margin-bottom: 2px;
}

.history-item-date {
  font-size: 9px;
  color: #718096;
}

.history-item-download-btn {
  background: transparent;
  border: none;
  color: #718096;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 4px;
  opacity: 0;
  transition: all 0.2s;
}

.history-list-item:hover .history-item-download-btn {
  opacity: 1;
}

.history-item-download-btn:hover {
  background: rgba(0, 210, 255, 0.15);
  color: #00d2ff;
}

.history-detail {
  flex: 1;
  overflow-y: auto;
  padding: 16px;
  background: rgba(14, 12, 22, 0.1);
}

.history-detail-content {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.screenshot-sec-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 6px;
}

.download-crop-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  background: rgba(0, 210, 255, 0.1);
  border: 1px solid rgba(0, 210, 255, 0.25);
  border-radius: 5px;
  color: #00d2ff;
  font-family: inherit;
  font-size: 10px;
  font-weight: 600;
  padding: 3px 8px;
  cursor: pointer;
  transition: all 0.2s;
}

.download-crop-btn:hover {
  background: rgba(0, 210, 255, 0.22);
  border-color: #00d2ff;
  box-shadow: 0 0 8px rgba(0, 210, 255, 0.3);
}

.detail-section h4 {
  font-size: 11px;
  font-weight: 700;
  color: #a0aec0;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  margin-bottom: 6px;
}

.detail-screenshot-wrapper {
  max-height: 150px;
  border-radius: 6px;
  overflow: hidden;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(0, 0, 0, 0.2);
  display: inline-flex;
}

.detail-screenshot {
  max-width: 100%;
  max-height: 150px;
  object-fit: contain;
}

.detail-prompt-text {
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 6px;
  padding: 8px 10px;
  font-size: 11.5px;
  color: #cbd5e0;
  line-height: 1.4;
}

.response-sec-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 6px;
}

.response-actions {
  display: flex;
  gap: 6px;
}

.response-actions button {
  font-family: inherit;
  font-size: 10px;
  font-weight: 600;
  padding: 3px 8px;
  border-radius: 4px;
  cursor: pointer;
  transition: all 0.2s;
}

.response-actions .copy-btn {
  background: #00d2ff;
  border: none;
  color: #0e0c16;
}

.response-actions .copy-btn:hover {
  background: #ffffff;
}

.response-actions .delete-btn {
  background: transparent;
  border: 1px solid rgba(255, 77, 77, 0.3);
  color: #ff4d4d;
}

.response-actions .delete-btn:hover {
  background: rgba(255, 77, 77, 0.1);
  border-color: #ff4d4d;
}

.detail-response-content {
  background: rgba(14, 12, 22, 0.4);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 6px;
  padding: 10px;
  max-height: 250px;
  overflow-y: auto;
}

.detail-response-text {
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  font-size: 12px;
  color: #e2e8f0;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
}

.select-prompt {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #718096;
  font-size: 12px;
}

@keyframes fadeIn {
  from { opacity: 0; transform: scale(0.98); }
  to { opacity: 1; transform: scale(1); }
}
</style>
