# Screen Genie

An Electron + Vue 3 desktop screenshot utility with region cropping, countdown timers, system tray integration, local capture history, and built-in AI vision tasks powered by OpenRouter and any OpenAI-compatible provider.

## Features

- **Flexible Screen Capture**
  - **Select Area:** Capture the active display (multi-monitor and HiDPI aware), drag to select a region, reposition or resize via corner handles, and inspect live pixel dimensions.
  - **Capture Delay:** Optional `0s`, `3s`, or `5s` countdown timer before capturing.
  - **Fullscreen Capture:** Instantly capture the active monitor, copy it to the clipboard, and open the AI assistant drawer.
- **Quick Overlay Actions**
  - **Copy** cropped selection directly to clipboard (`Enter`).
  - **Save to Disk** as a PNG file (`Ctrl+S` / `Cmd+S`).
  - **Save** crop directly into your local history log.
  - **Smart AI Tasks** drawer for instant vision analysis on the captured region.
- **Smart AI Vision Tasks & Multi-Provider Support**
  - Preconfigured tasks: **Text Extraction (OCR)**, **Table Detection** (Markdown output), **Image Description**, and **Code Explanation**.
  - **Custom Tasks:** Create and manage custom prompt tasks with per-task provider and model selection.
  - **OpenAI-Compatible Providers:** Defaults to [OpenRouter](https://openrouter.ai/), with support for adding custom providers (e.g., OpenAI, local Ollama/LM Studio endpoints, etc.) and testing connectivity.
- **Encrypted Settings & Local History**
  - Stores settings and capture logs in a local SQLite database (`history.db` in Electron `userData`).
  - Encrypts API keys using Electron `safeStorage` (OS-level credential store) with an AES-256-GCM fallback.
  - Optional screenshot & AI response logging (defaults to `<Pictures>/Screen Genie`, configurable via folder picker) with preview, copy, download, and delete controls.
- **System Tray & Global Shortcut**
  - Runs quietly in the system tray when closed (`Show`, `Hide`, `Quit`, or double-click tray icon to toggle).
  - Press `Ctrl+Alt+S` (`Cmd+Alt+S` on macOS) anywhere to show the main window.

## Tech Stack

- **Desktop & Build:** Electron, `electron-vite`, `electron-builder`
- **Frontend:** Vue 3, TypeScript, Vite
- **Database & Storage:** `better-sqlite3`, Electron `safeStorage`
- **AI Client:** `openai` SDK (configured for OpenRouter and OpenAI-compatible APIs) Bring your own key (BYOK)

## Prerequisites

- **Node.js** (v20+ recommended; tested with v24)
- **npm**
- Native build toolchain (required only if rebuilding `better-sqlite3` from source on your OS)

## Getting Started

```bash
# Install dependencies
npm install

# Start in development mode
npm run dev
```

## Available Scripts

| Command             | Description                                                                     |
| ------------------- | ------------------------------------------------------------------------------- |
| `npm run dev`       | Run Electron + Vite in development mode with hot reload                         |
| `npm run build`     | Build main, preload, and renderer bundles into `out/`                           |
| `npm run build-win` | Build bundles and package Windows NSIS installer + portable `.exe` into `dist/` |
| `npm run preview`   | Preview the built Electron app                                                  |
| `npm run typecheck` | Run `vue-tsc` type checking                                                     |
| `npm run lint`      | Run ESLint across the project                                                   |
| `npm run format`    | Format source files with Prettier                                               |

## Packaging & Releases

### Local Windows Build

```bash
npm run build-win
```

Outputs are generated in `dist/`:

- `Screen Genie Setup <version>.exe` (NSIS installer)
- `Screen Genie <version>.exe` (portable executable)

### GitHub Actions Release Workflow

The workflow in [`.github/workflows/release.yml`](.github/workflows/release.yml) builds release artifacts for **Windows** (`.exe`), **macOS** (`.dmg`, `.zip`), and **Linux** (`.AppImage`), and publishes them to GitHub Releases:

- **Automatic release on tag push:**
  ```bash
  git tag v1.0.1
  git push origin v1.0.1
  ```
- **Manual trigger:** Run **Release Screen Genie** from the GitHub **Actions** tab (optionally provide a `release_tag` input to create a draft GitHub Release).

## Keyboard Shortcuts

| Context         | Shortcut                   | Action                                      |
| --------------- | -------------------------- | ------------------------------------------- |
| Global          | `Ctrl+Alt+S` / `Cmd+Alt+S` | Show Screen Genie window                    |
| Capture Overlay | `Enter`                    | Copy selected region to clipboard           |
| Capture Overlay | `Ctrl+S` / `Cmd+S`         | Save selected region as PNG                 |
| Capture Overlay | `Esc`                      | Close AI drawer (if open) or cancel overlay |

## Project Structure

```text
screen-genie/
├── .github/workflows/
│   └── release.yml          # Multi-platform GitHub Actions release workflow
├── resources/               # App and tray icons (icon.ico, icon.png, icon.svg)
├── src/
│   ├── main/
│   │   ├── index.ts         # Electron main process, tray, capture, IPC, AI tasks
│   │   └── db.ts            # SQLite history & encrypted settings storage
│   ├── preload/
│   │   └── index.ts         # Context-isolated preload bridge
│   └── renderer/
│       ├── index.html
│       ├── public/          # Static renderer assets
│       └── src/
│           ├── App.vue
│           ├── main.ts
│           └── components/
│               ├── Dashboard.vue  # Floating control panel, settings, history UI
│               └── Overlay.vue    # Fullscreen crop overlay & AI drawer
├── electron.vite.config.ts
└── package.json
```

## License

This project is licensed under the [MIT License](LICENSE).
