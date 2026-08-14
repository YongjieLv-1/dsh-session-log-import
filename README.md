<p align="right">
  <a href="./README.zh.md">中文</a> | <strong>English</strong>
</p>

# dsh-session-log-import

Import DeepSeek Harness **session-log export ZIPs** (archives produced by the official "Session log" export button) back into the local session store. Imported sessions appear in the session list and are immediately resumable; sub-sessions and attachments (images) are restored along with them.

Pure add-on: no changes to the DSH core. The host half registers one exact route `POST /api/session.import`; the browser half injects a Session Header button plus a drag-and-drop dialog.

## Features

- **Full import: root session + sub-sessions + attachments** — `session.jsonl` (or `.zstd`) as the root log, `subagents/<id>/session.jsonl[.zstd]` as sub-sessions, `media/<attachmentId>.<ext>` as attachments — all re-encoded through the official `SessionPersistence.create` + `append` and `attachments.saveImage` paths.
- **Drag-and-drop / file picker** — the Session Header "Import log" button opens a dialog; drop a ZIP or choose one.
- **Target workspace configurable** — defaults to the current session's cwd, editable to any local directory (via the `X-Import-Cwd` header), so cross-machine imports never hit `SessionCwdConflict`.
- **Path normalization** — `f:/dir/`, `F:\dir` and similar forms are unified to lowercase drive + backslash, avoiding duplicate project directories from casing/separator differences.
- **Automatic list refresh** after import.
- **Duplicate-import guard** — every session id is pre-checked; any existing id rejects the whole archive (`DUPLICATE_SESSION`), leaving no partial state.
- **Safe unpacking with size limits** — per-entry ≤ 256 MiB, total ≤ 512 MiB after decompression; zip-bomb and memory protection.
- **Structured error codes** — `DUPLICATE_SESSION` / `UNSUPPORTED_VERSION` / `MISSING_ROOT_LOG` / `BAD_ARCHIVE` / `EXPAND_LIMIT` / `INVALID_LOG`, mapped to localized copy in the browser; `MISSING_ROOT_LOG` also lists the ZIP's actual entries for diagnosis.
- **Bilingual UI** — dialog and error copy follow the interface language (zh/en).

## Installation

### From npm (after publishing)

```bash
dsh plugin --profile web add dsh-session-log-import
dsh --profile web   # restart to activate
```

### From GitHub (source install)

```bash
dsh plugin --profile web add github:YongjieLv-1/dsh-session-log-import
```

pnpm ≥10 refuses to run a git dependency's `prepare` script on first install; follow the `dsh` hint and add the package to `allowBuilds` in the profile's `pnpm-workspace.yaml`, then re-run. This package's `prepare` only validates artifact integrity — it executes no network or compilation code.

### Manual (local development)

```bash
# 1. Put the whole directory under the profile's node_modules (Cordis resolves bare specifiers from here)
cp -r dsh-session-log-import "$HOME/.dsh/profiles/node_modules/"

# 2. Mount it in the profile's cordis.patch.yml
# - insert:
#     - id: session-log-import
#       name: 'dsh-session-log-import'

# 3. Restart the web profile
```

> Host-half (`lib/index.js`) changes require a web-profile restart; browser-half (`lib/client.js`) changes only need a page refresh.

## Usage

1. Open any session and click the **Import log** button in its header.
2. Confirm or edit the target workspace directory (defaults to the current session's cwd).
3. Drop the exported ZIP onto the dashed area, or click **Choose file…**.
4. When done, the session appears in the list; open it to continue the conversation, images included.

> If the imported session id already exists locally (e.g. a previous import), the import is refused with a hint to resume the existing session instead. The ZIP's own `cwd` is used only when no target directory is specified.

## Testing an import locally (duplicates are expected)

ZIPs exported from local sessions keep their original id, so importing them locally always trips the `DUPLICATE_SESSION` guard. To exercise the success path, rewrite the id with the bundled tool (it touches only the header line, never the rest of the file):

```bash
node tools/rewrite-session-id.mjs session.zip session-copy-001 session-copy.zip
```

Then drop `session-copy.zip` into the dialog.

## Structure

```
dsh-session-log-import/
├── package.json             # dsh.bundle + dsh.client manifests (official plugin format)
├── cordis.patch.yml         # bundle patch: mounts the plugin row on install
├── scripts/prepare.mjs      # pnpm prepare hook: artifact integrity check
├── tools/
│   └── rewrite-session-id.mjs  # safe id-rewrite tool (local testing)
├── lib/
│   ├── index.js             # host half: /api/session.import route, parse, re-encode
│   ├── client.js            # browser half: header button, dialog, drag-and-drop
│   ├── invariant.js         # assertion helpers
│   └── types/               # TypeScript declarations
└── README.md
```

## Limitations

- One ZIP per import; import repeatedly for batches.
- Decompression is in-memory (bounded); for very large archives (> 100 MiB compressed) prefer exporting in parts.
- If a referenced media file is corrupt, that attachment is skipped with a warning, and the success summary reports the skipped count.
- The host half depends on `ctx.sessionPersistence` / `ctx.attachments` / `ctx.webServer` / `ctx.logger` — standard DSH web-profile services.

## Development

- After editing `lib/client.js`, **refresh the browser** (the bundle is served from disk).
- After editing `lib/index.js`, **restart the web profile** (host modules do not hot-reload).
- No compile step: the browser half is a hand-written `window.__ModuleLoader__.load` factory depending on the same seed modules as the official export bundle (`react`, `@deepseek-ai/dsh-client-runtime/client`, …). `npm run prepare` runs an install-time integrity check.

## License

[MIT](./LICENSE)
