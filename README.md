<div align="center">

# 📥 dsh-session-log-import

**Import DeepSeek Harness session-log ZIPs — restore sessions, subagents & attachments in one step.**

[![License: MIT](https://img.shields.io/badge/license-MIT-22c55e.svg)](./LICENSE)
[![DeepSeek Harness](https://img.shields.io/badge/DeepSeek%20Harness-rc.6-4f7cff)](https://github.com/deepseek-ai/DeepSeek-Harness)
[![Platform](https://img.shields.io/badge/platform-web-8b5cf6)](https://github.com/deepseek-ai/DeepSeek-Harness)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-f97316)](CONTRIBUTING.md)

**[English](README.md)** · **[中文](README.zh.md)**

</div>

---

A pure add-on plugin for [DeepSeek Harness](https://github.com/deepseek-ai/DeepSeek-Harness) (DSH) that brings back the archives produced by the official **"Session log"** export button. Imported sessions reappear in the session list and are immediately resumable — sub-sessions and image attachments come along too.

No core modifications: the **host half** registers one exact route (`POST /api/session.import`); the **browser half** injects a Session Header button plus a drag-and-drop dialog.

## ✨ Features

| | |
|---|---|
| 🗂️ **Full import** | Root session + sub-sessions + attachments, re-encoded through the official `SessionPersistence.create`/`append` and `attachments.saveImage` paths |
| 🎯 **Target workspace** | Pick any local directory (defaults to the current session's cwd); cross-machine imports never hit `SessionCwdConflict` |
| 🖱️ **Drag & drop** | Drop a ZIP onto the dialog or click **Choose file…** |
| 🔁 **List auto-refresh** | The session list updates right after a successful import |
| 🛡️ **Duplicate guard** | Every session id is pre-checked; an existing id rejects the whole archive (`DUPLICATE_SESSION`) — no partial state |
| 🧱 **Zip-bomb safe** | Per-entry ≤ 256 MiB, total ≤ 512 MiB decompressed |
| 🌏 **Bilingual** | Dialog and error copy follow the UI language (zh/en) |
| 🔎 **Diagnosable** | Structured error codes plus the ZIP's actual entry list on `MISSING_ROOT_LOG` |

## 🚀 Quick start

<details open>
<summary><b>Install</b></summary>

```bash
# from npm (once published)
dsh plugin --profile web add dsh-session-log-import

# or from GitHub
dsh plugin --profile web add github:YongjieLv-code/dsh-session-log-import

# restart to activate
dsh --profile web
```

> **pnpm ≥ 10**: the first git install refuses to run the `prepare` script. Follow the `dsh` hint — add the package to `allowBuilds` in the profile's `pnpm-workspace.yaml`, then re-run. This package's `prepare` only validates artifact integrity; it executes no network or compilation code.

</details>

<details>
<summary><b>Use</b></summary>

1. Open any session and click **Import log** in its header.
2. Confirm or edit the target workspace (defaults to the current session's cwd).
3. Drop the exported ZIP onto the dashed area, or click **Choose file…**.
4. The session appears in the list — open it and keep chatting, images included.

</details>

<details>
<summary><b>Test locally</b> (duplicates are expected)</summary>

Local exports keep their original session id, so importing them locally always trips the `DUPLICATE_SESSION` guard. To exercise the success path, rewrite the id with the bundled tool — it touches only the header line:

```bash
node tools/rewrite-session-id.mjs session.zip session-copy-001 session-copy.zip
```

Then drop `session-copy.zip` into the dialog.

</details>

## 🧩 How it works

```
   browser half                       host half
┌───────────────────────┐     ┌──────────────────────────────────────┐
│  Import log  button   │     │  POST /api/session.import            │
│  drag & drop dialog   │────▶│  ├─ unzip (size-limited)             │
│  cwd input            │     │  ├─ validate header/version/seq      │
│  zh/en error copy     │     │  ├─ duplicate-id precheck            │
└───────────────────────┘     │  ├─ create + append (official)      │
                              │  └─ saveImage (content-addressed)   │
                              └──────────────────────────────────────┘
```

## 📦 Package layout

```
dsh-session-log-import/
├── package.json              # dsh.bundle + dsh.client manifests
├── cordis.patch.yml          # bundle patch — mounts the plugin row
├── scripts/prepare.mjs       # pnpm prepare hook (artifact check)
├── tools/
│   └── rewrite-session-id.mjs  # safe id rewrite for local testing
└── lib/
    ├── index.js              # host half — import route, parse, re-encode
    ├── client.js             # browser half — button, dialog, drag & drop
    ├── invariant.js          # assertion helpers
    └── types/                # TypeScript declarations
```

## ⚠️ Limitations

- One ZIP per import; import repeatedly for batches.
- Decompression is in-memory (bounded); prefer exporting in parts for very large archives (> 100 MiB compressed).
- A corrupt media reference is skipped with a warning; the success summary reports the skipped count.
- The host half relies on standard DSH web-profile services: `ctx.sessionPersistence` / `ctx.attachments` / `ctx.webServer` / `ctx.logger`.

## 🛠️ Development

- **`lib/client.js`** changes → refresh the browser (the bundle is served from disk).
- **`lib/index.js`** changes → restart the web profile (host modules do not hot-reload).
- No compile step: the browser half is a hand-written `window.__ModuleLoader__.load` factory using the same seed modules as the official export bundle (`react`, `@deepseek-ai/dsh-client-runtime/client`, …).
- `npm run prepare` runs an install-time integrity check.

## 📄 License

[MIT](./LICENSE) — Copyright © 2026 [YongjieLv-code](https://github.com/YongjieLv-code)
