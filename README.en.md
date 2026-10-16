<div align="center">

# ZaiGUI

<img src="logo/zaigui-logo.png?v=2" width="120" height="120" alt="ZaiGUI" />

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

**Phone remote control (new in 2.2.12)** — scan a QR from your phone on the same Wi-Fi and you get the entire plugin UI, scaled for the phone — session stream, tool cards, reasoning blocks, task list, subagents and the input bar, all fully functional. Click the phone icon in the desktop header to show the QR; once scanned, phone and desktop stay in two-way sync: a message sent from the phone appears on the desktop, streaming output generated on the desktop lands on the phone live, and creating or switching a session on either side refreshes the other's session list. When connected, a green dot appears under the desktop phone icon; click it for a "Connected" card (status, elapsed time, disconnect). Works over a direct LAN link (a Kotlin-side HTTP + SSE bridge on a random port) — no cloud relay, with a one-time token in the URL as the credential. Also: the input box now supports **Ctrl/Cmd+Enter for a newline** (same as Shift+Enter), for structured writing

**Official capability fusion (new in 1.0.0)** — plugin marketplace panel (browse / install / update / toggle ZCode CLI plugins), hooks management & trust review (7 event groups, first-use manual review, fail-closed, run visualization), unified background-task panel (background bash / workflows / subagents / monitors aggregated, unified cancel), hosted off-peak queue, dynamic workflows DWF (run timeline & resume, saved-workflow management, dedicated create/amend approval views, in-run questions escalated to the user; **since 2.2.12 the in-stream run card mirrors the official client** — phase heartbeat lamps, subagent tile-face pills, artifact strip, a 1:1 port of the official WorkflowRunDigest), enhanced permission responses (once / session / project scopes + deny reason), advanced settings page (whitelisted read/write of 20 official config keys), agents settings aligned with official semantics (dual scope / reserved names / project-scope stripping / full fields / two-way state); protocol face cross-checked against the official open-source source of truth across all 105 methods, with event replay after disconnects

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

(All taken from ZaiGUI — dev mode with mock demo data, identical rendering to the in-IDE webview)

**Phone remote control (2.2.12) — scan on the same Wi-Fi, the whole UI runs on your phone**

| Phone main screen: responsive three-column shell | Sidebar drawer: floating overlay |
| :---: | :---: |
| <img src="docs/screenshots/zaigui-mobile-main.png?v=1" width="280" alt="Phone main" /> | <img src="docs/screenshots/zaigui-mobile-sidebar.png?v=1" width="280" alt="Phone sidebar" /> |
| **Phone chat: streaming / tool cards / input bar** | **Phone Settings·Models: single-column full-width cards** |
| <img src="docs/screenshots/zaigui-mobile-chat.png?v=1" width="280" alt="Phone chat" /> | <img src="docs/screenshots/zaigui-mobile-models.png?v=1" width="280" alt="Phone models" /> |
| **Phone Settings·Usage: 2×2 activity grid** | **Phone settings nav: no group labels, uniform height** |
| <img src="docs/screenshots/zaigui-mobile-usage.png?v=1" width="280" alt="Phone usage" /> | <img src="docs/screenshots/zaigui-mobile-settings-nav.png?v=1" width="280" alt="Phone settings nav" /> |

**Desktop QR dialog (header phone icon → scan)**

| <img src="docs/screenshots/zaigui-remote-dialog.png?v=1" width="880" alt="Remote dialog" /> |
| :---: |

**Dynamic workflow run card (2.2.12, 1:1 replica of the official client)**

| In-stream run card: phase heartbeat lamps + rail + subagent tile-face pills |
| :---: |
| <img src="docs/screenshots/zaigui-workflow-card.png?v=1" width="880" alt="Workflow run card" /> |

**Chat & Subagents**

| Main session: streaming / tool-call cards / todo list | Subagent detail dialog: prompt / tool calls / full transcript |
| :---: | :---: |
| <img src="docs/screenshots/zaigui-main.png?v=6" width="420" alt="Main session" /> | <img src="docs/screenshots/zaigui-subagent.png?v=6" width="420" alt="Subagent detail" /> |
| **History (search / rename / bulk delete)** | **Welcome (idle state: preset mode & thought level)** |
| <img src="docs/screenshots/zaigui-history.png?v=6" width="420" alt="History" /> | <img src="docs/screenshots/zaigui-welcome.png?v=6" width="420" alt="Welcome" /> |

**Approvals & Background Tasks (1.0.0 permission enhancements)**

| Plan approval (ExitPlanMode): full plan + approve / reject feedback | Tool approval: once / remember for session / remember for project + deny reason |
| :---: | :---: |
| <img src="docs/screenshots/zaigui-plan-approval.png?v=6" width="420" alt="Plan approval" /> | <img src="docs/screenshots/zaigui-permission.png?v=6" width="420" alt="Tool approval" /> |
| **Unified background-task panel: agent / bash / workflow / dynamic_workflow / monitor_mcp, cancellable (1.0.0)** | |
| <img src="docs/screenshots/zaigui-bgtasks.png?v=6" width="880" alt="Background tasks" /> | |

**Input Enhancements**

| `@` file references (chips + completion) | `/` skill invocation completion |
| :---: | :---: |
| <img src="docs/screenshots/zaigui-input-at.png?v=6" width="420" alt="@ file completion" /> | <img src="docs/screenshots/zaigui-input-slash.png?v=6" width="420" alt="/ skill completion" /> |

**Settings (five new tabs in 1.0.0: Marketplace / Hooks / Off-peak / Workflows / Advanced)**

| Basic (theme / font / language / environment) | Models (built-in channels + third-party toggles) |
| :---: | :---: |
| <img src="docs/screenshots/zaigui-settings-basic.png?v=6" width="420" alt="Basic" /> | <img src="docs/screenshots/zaigui-settings-models.png?v=6" width="420" alt="Models" /> |
| **Plugin marketplace: browse / install / update / toggle (1.0.0)** | **Hooks: 7-event view + trust review (1.0.0)** |
| <img src="docs/screenshots/zaigui-settings-market.png?v=6" width="420" alt="Marketplace" /> | <img src="docs/screenshots/zaigui-settings-hooks.png?v=6" width="420" alt="Hooks" /> |
| **Advanced: 20 official ConfigKeys (1.0.0)** | **Off-peak queue (1.0.0)** |
| <img src="docs/screenshots/zaigui-settings-advanced.png?v=6" width="420" alt="Advanced" /> | <img src="docs/screenshots/zaigui-settings-offpeak.png?v=6" width="420" alt="Off-peak" /> |
| **Workflows: saved workflows, script + mermaid (1.0.0)** | **Agent editor: full official-semantics fields (1.0.0)** |
| <img src="docs/screenshots/zaigui-settings-workflows.png?v=6" width="420" alt="Workflows" /> | <img src="docs/screenshots/zaigui-settings-agents.png?v=6" width="420" alt="Agents" /> |
| **Usage** | **Memory** |
| <img src="docs/screenshots/zaigui-settings-usage.png?v=6" width="420" alt="Usage" /> | <img src="docs/screenshots/zaigui-settings-memory.png?v=6" width="420" alt="Memory" /> |
| **Skills (three-source scan & enablement)** | **MCP (servers / tools / logs)** |
| <img src="docs/screenshots/zaigui-settings-skills.png?v=6" width="420" alt="Skills" /> | <img src="docs/screenshots/zaigui-settings-mcp.png?v=6" width="420" alt="MCP" /> |
| **Browser (browser-use host config)** | |
| <img src="docs/screenshots/zaigui-settings-browser.png?v=6" width="880" alt="Browser" /> | |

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
