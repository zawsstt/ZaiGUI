<div align="center">

# ZaiGUI

<img src="logo/zcgui-window-soft.svg" width="120" height="120" alt="ZaiGUI" />

**English** · [简体中文](README.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

</div>

**ZaiGUI** brings the [ZCode](https://zcode.z.ai/cn) coding assistant into your JetBrains IDE — no terminal switching, no leaving the editor. Sessions, chats, models, and task management all live in a single tool window, and the AI's browser-use tools can directly drive the plugin's embedded browser.

ZaiGUI is a **personal enhanced edition** of the open-source project **[zcgui](https://github.com/csuftt/zcode-jetbrains-plugin)** (csuftt, MIT): built on the zcgui codebase, it closely follows the official ZCode open-source releases and fuses official host capabilities (plugin marketplace, hooks, background tasks, dynamic workflows, etc.), published as an independent plugin that can coexist with the original.

> 🙏 Acknowledgment lineage: **[CC GUI (jetbrains-cc-gui)](https://github.com/zhukunpenglinyutong/jetbrains-cc-gui)** (MIT — the origin of the UI design: overall layout, status panels, input-area interactions, and the theming system; file-type icons also come from that project; thanks to [zhukunpenglinyutong](https://github.com/zhukunpenglinyutong)) → **[zcgui](https://github.com/csuftt/zcode-jetbrains-plugin)** (csuftt, MIT — the direct upstream and the main implementation source of this project) → ZaiGUI. Many thanks to all the authors along the way.

> Third-party community plugin, not affiliated with ZCode / Z.ai. Requires a locally installed and logged-in ZCode CLI.
>
> A personally maintained enhanced edition, updated as time permits; general improvements are best contributed upstream to zcgui to benefit more users.

## Installation

- **Marketplace**: search for **ZaiGUI** in Settings → Plugins → Marketplace (independent from the original ZC GUI plugin and can coexist; for daily use enable only one of them to avoid both plugins driving sessions at the same time);
- **Manual**: download `ZaiGUI-<version>.zip` from [GitHub Releases](https://github.com/zawsstt/ZaiGUI/releases), then Settings → Plugins → ⚙ → Install Plugin from Disk and pick the zip.

## Why this project

I'm a long-time user of the zcgui (ZC GUI) + ZCode combo — managing AI sessions in the IDE sidebar, watching streaming output and tool calls without ever switching to a terminal. After ZCode went open source, many official host capabilities (plugin marketplace, hooks, dynamic workflows...) became available on the protocol surface; rather than waiting for upstream scheduling, I built it myself — ZaiGUI is a personal enhanced edition on the zcgui codebase, closely tracking official open-source releases.

Using CLI-based AI tools inside an IDE is awkward for everyone, no matter whose CLI it is:

- **Switching to the terminal loses context**: hit ALT+F12, type a command, and while the AI works you scroll logs wondering what it's actually doing
- **Fragmented session management**: to revisit old sessions or run several tasks in parallel, you have to dig through the CLI's local storage
- **No runtime control**: switching models, tuning thinking depth, checking remaining context and quota — all require remembering command-line arguments

This project has exactly one goal: **use ZCode's core capabilities where you write code**. Open the tool window, run one task per tab, watch streaming conversations render in real time, and see what subagents are doing, how the task list is progressing, and which files were changed — at a glance.

## Features

**Official capability fusion (new in 0.4.0)** — plugin marketplace panel (browse / install / update / toggle ZCode CLI plugins), hooks management & trust review (7 event groups, first-use manual review, fail-closed, run visualization), unified background-task panel (background bash / workflows / subagents / monitors aggregated, unified cancel), hosted off-peak queue, dynamic workflows DWF (run timeline & resume, saved-workflow management, dedicated create/amend approval views, in-run questions escalated to the user), enhanced permission responses (once / session / project scopes + deny reason), advanced settings page (whitelisted read/write of 20 official config keys), agents settings aligned with official semantics (dual scope / reserved names / project-scope stripping / full fields / two-way state); protocol face cross-checked against the official open-source source of truth across all 105 methods, with event replay after disconnects

**Chat** — streaming output (thinking / content / tool calls rendered live), Markdown / Mermaid / code highlighting, thinking-time stats, message queuing (Enter while generating queues the message; queued cards can be sent or removed instantly, or steered into the running turn — the AI receives the instruction mid-turn and adjusts course without interruption, steered messages carry a ⚡ badge), edit-and-resend for the latest user message (auto rewinds that turn and regenerates), in-session scheduled sends (preset time + prompt fired automatically, with target model / new-session options and a cross-session task list), Ctrl+F in-session search (case / whole-word / regex), message anchor navigation (user-message dots + hover preview)

**Multi-tasking** — parallel sessions in multiple tabs (each tab has an isolated context), auto-restore on IDE restart, session list / rename (with AI title regeneration from recent conversation) / search / batch multi-select delete, archiving for rarely-used sessions (auto-archive supported), and one-click forking from any earlier reply (works even while a task is running)

**Process visibility** — live task list (TodoWrite) progress, subagent (Agent) panel with execution-process / final-report popups, file-change stats (click to open in the editor, inline before/after diff), AskUserQuestion interaction dialogs (docked at the bottom, minimizable, waits indefinitely by default, reviewable after the turn), plan-mode (ExitPlanMode) approval dialogs

**Goal mode** — set a long-running goal with `/goal` and it drives itself across multiple turns: after each turn the server independently verifies progress (timeline separator cards show pass/fail plus the next action), auto-continuing until the goal is met; the corner goal card tracks iterations / elapsed time / verifying status in real time, with pause / resume / replace / confirm-to-clear controls, and goal state survives restarts

**Embedded browser** — the Header globe button expands a browser column to the right of the chat area: multiple tabs (globally shared, persist across sessions), back / forward / refresh / address bar / free-size viewport (DevTools device-toolbar style virtual screen) / DevTools / open externally, plus a browser console (CDP) for clearing site data and site overview; the plugin hosts the browser-use reverse protocol, so the AI can drive this browser — navigate, screenshot, execute JS, run playwright locators and CUA mouse/keyboard actions — with zero configuration

**Runtime control** — model dropdown (builtin channels follow the active channel in the ZCode client; manual refresh inside the dropdown), permission mode (build / edit / plan / yolo) and thinking level (per model), adjustable; preselectable in the standby state (before a session exists), applied when the session is created; context-capacity ring (usage breakdown + cache hits), 5-hour / weekly quota queries

**Settings center** — seven tabs: General (theme / font / language / custom colors + environment paths), Models (builtin channels follow the ZCode client config — only the active one is shown, annotated with how it was resolved: client-selected or fallback; builtin channels support a custom API Key — team-plan users can fill in a team project key from the BigModel open platform to bill the team quota, with the card showing the key actually used for billing (masked by default, revealable) and its source, plus a billing reminder when unset; third-party providers can be toggled; paths follow data-directory migration; add/remove guides you to ZCode config with one-click open), Usage (App usage: local session stats covering third-party models, 7-day / 30-day / all ranges; GLM plan usage: quota cards + model/tool usage curves and detail tables, with the queried credential source and key (masked) labeled), Memory (AGENTS.md instruction memory + auto memory, creatable when missing), Skills (global / project / plugin three-source scan, inline enable/disable), MCP (server list / tool list / connection logs), Other (input-history completion toggle and history management)

**Environment check** — on startup verifies Node.js (≥18) / ZCode CLI / login credentials; on failure the top bar shows a notice with per-item fix entry points and a re-check button (missing credentials no longer block startup — a hint is shown instead); paths can be configured manually and are auto-detected when left blank

**IDE integration** — right-click a file in the project view / editor tab to send it, right-click selected code in the editor to send it to the input box (Ctrl+Alt+K), copy selection reference (path + line numbers); files, memory, skills, and MCP configs all open in the editor with one click

**Input enhancements** — `@` file references (chip + completion; pasted absolute paths or files dragged from the OS become chips), `/` skill invocation, long-paste collapsing, input-history browsing with prefix ghost completion (Tab to accept)

**Multi-language** — 简体中文 / English / 日本語 / 한국어 / 繁體中文, switches automatically with the IDE UI language

## Screenshots

**Embedded browser · browser-use host (a highlight of ZCode client, recreated here)**

![Embedded browser: right-side column of the chat area; the AI's browser-use tools drive this browser directly](docs/screenshots/embedded-browser.png)

The Header globe button expands a browser column to the right of the chat area (above): toolbar with back / forward / refresh / address bar / free-size viewport / DevTools / open externally; tabs are globally shared and persist across sessions; the width is draggable and pages survive collapse.

It is more than a built-in browser — the plugin implements the ZCode app-server's **browser-use host protocol** (reverse requests `interaction/browserList` / `browserExecute`), so when the AI calls browser-use tools they land **with zero configuration** in this embedded JCEF browser:

- **Navigation & capture**: newTab / navigate / screenshot / evaluate — screenshots go straight back to the model
- **playwright locator passthrough**: getByRole / getByText / label / testid / and / or / nth / css selector chains; ARIA-tree DOM snapshots for the AI to read
- **CUA mouse & keyboard**: coordinate clicks / typing / drag / scroll / key combos; JS dialogs are suspended for handling
- **Tab lifecycle**: markDeliverable / markHandoff / finalize markers and read-back; tab.close really closes
- **Free-size viewport**: DevTools device-toolbar style — centered virtual screen in a mailbox, zoom levels, size persistence
- When playwright is unavailable, the AI degrades **gracefully** with title / get_visible_dom / screenshot, so the pipeline always works

> The screenshot above is an actual scene of the AI opening the webview debug page in the embedded browser — screenshot capture, DOM reading, and GUI acceptance were all self-driven by the AI.

**Chat & process visibility** (screenshots below are from webview standalone dev mode with mock demo data; the UI is identical inside the IDE)

| Streaming: thinking blocks / subagent cards / stop button / auto mode switch | Full session: batched tool-group cards / task list / subagent & background notification cards / Mermaid |
| :---: | :---: |
| ![Streaming](docs/screenshots/streaming.png) | ![Full session](docs/screenshots/chat-main.png) |
| **Subagent execution popup: task instructions / tool calls / summary** | **Subagent final-report popup: full Markdown reading, switchable with the execution popup** |
| ![Subagent execution](docs/screenshots/subagent-detail.png) | ![Subagent final report](docs/screenshots/subagent-report.png) |
| **Plan-mode approval (ExitPlanMode): full plan in Markdown + approve / reject feedback; approving exits plan mode and starts execution** | |
| ![Plan-mode approval](docs/screenshots/plan-mode.png) | |

**Goal mode (/goal auto-continuing turns)**

| Multi-turn progress: per-turn verification separator cards (not passed → next action) + goal card iterations / elapsed / verifying | All turns done: final verification passed, goal card switches to complete |
| :---: | :---: |
| ![Goal mode in progress](docs/screenshots/goal-processing.png) | ![Goal mode complete](docs/screenshots/goal-done.png) |

**Input enhancements & multi-tasking**

| `@` file reference completion | `/` skill invocation |
| :---: | :---: |
| ![@ file completion](docs/screenshots/input-at.png) | ![/ skill completion](docs/screenshots/input-slash.png) |
| **Session history (search / multi-select delete)** | **Welcome page (standby preselect of mode & thinking level)** |
| ![Session history](docs/screenshots/history.png) | ![Welcome page](docs/screenshots/welcome.png) |

**Settings center**

| General (theme / font / language / custom colors + environment paths) | Model management (builtin channel read-only + resolution badge / third-party toggles) |
| :---: | :---: |
| ![General settings](docs/screenshots/settings-basic.png) | ![Model management](docs/screenshots/settings-models.png) |
| **Usage (App usage: local session stats + third-party model details)** | **Memory (instruction / auto memory management)** |
| ![Usage](docs/screenshots/settings-usage.png) | ![Memory](docs/screenshots/settings-memory.png) |
| **Skills (three-source scan & enable management)** | **MCP (server list / tool list / connection logs)** |
| ![Skills](docs/screenshots/settings-skills.png) | ![MCP](docs/screenshots/settings-mcp.png) |
| **Other (input-history completion & management)** | |
| ![Other](docs/screenshots/settings-other.png) | |

## Build from source

```bash
# One-click clean + rebuild (recommended):
#   clean Gradle build dirs + webview cache → build both webview artifacts (multi-file + sourcemap / singlefile fallback) → buildPlugin
#   Output: intellij-plugin/build/distributions/ZaiGUI-<version>.zip (offline install in the IDE)
./build.sh               # full clean + rebuild
./build.sh --skip-clean  # incremental build, no clean

# ... or step by step:
cd webview && npm install && npm run build && npm run build:single && cd ..
./gradlew :intellij-plugin:buildPlugin

# ... or launch a sandbox IDE to try it out directly
./gradlew :intellij-plugin:runIde
```

The frontend can be developed standalone, independent of the IDE (auto-switches to a mock data source): `cd webview && npm run dev`

In production mode the plugin serves the multi-file build from a built-in HttpServer (127.0.0.1, random port) — the webview gets a real origin and sourcemaps, so DevTools can show TS/TSX sources with breakpoints; if the server fails to start it automatically falls back to singlefile loading.

## How it works

The plugin starts ZCode's app-server as a child process (`node zcode.cjs app-server`) and drives sessions over JSON-RPC on stdin/stdout; events are dispatched per session, throttled, and pushed to JCEF in batches, where a frontend reducer incrementally folds them into the message tree and derived state (tasks / subagents / file changes). The plugin also acts as a host implementing the app-server's browser-use host protocol (reverse requests `interaction/browserList` / `browserExecute`), landing the AI's browser tools in the embedded JCEF browser.

```mermaid
graph LR
    UI[webview React UI] <-->|"JCEF bridge (16ms event batching)"| Plugin[Intellij Plugin<br/>multi-tab + JS bridge + embedded browser]
    Plugin --> Client[protocol-client<br/>JSON-RPC client]
    Client <-->|"stdio"| CLI[ZCode app-server]
    CLI --> API[Z.ai / GLM API]
    CLI -.->|"browser-use reverse requests"| Plugin
```


## Acknowledgments

- **[CC GUI (jetbrains-cc-gui)](https://github.com/zhukunpenglinyutong/jetbrains-cc-gui)** ([zhukunpenglinyutong](https://github.com/zhukunpenglinyutong), MIT) — origin of the UI design: overall layout, status panels, input-area interactions, theming system; file-type icons also taken from that project
- **[zcgui](https://github.com/csuftt/zcode-jetbrains-plugin)** ([csuftt](https://github.com/csuftt), MIT) — the direct upstream and the main implementation source of this project
- **[codicon](https://microsoft.github.io/vscode-codicons/)** (MIT) — UI icons
- **[ZCode](https://zcode.z.ai/cn)** — the AI coding service this plugin integrates with

## Disclaimer

This is a personal open-source project based on zcgui (upstream lineage CC GUI → zcgui → ZaiGUI, all MIT), not an official ZCode / Z.ai product; the "ZCode" and "Zai" names and logos belong to their respective owners. Fees and quota consumption are charged to your ZCode account; please comply with the ZCode terms of service. The protocol implementation is based on analysis of the CLI app-server interface and cross-checks against the official open-source repository; it may need adaptation as official versions evolve.

## License

[MIT](LICENSE)
