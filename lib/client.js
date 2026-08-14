window.__ModuleLoader__.load({
	id: "dsh-session-log-import",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		let _deepseek_ai_dsh_client_runtime_client = require("@deepseek-ai/dsh-client-runtime/client");
		let react_jsx_runtime = require("react/jsx-runtime");
		let react = require("react");
		let _deepseek_ai_dsh_client_ui_primitives = require("@deepseek-ai/dsh-client-ui-primitives");
		//#region lib/types/client/controller.js
		/** Browser import state shared by the Session Header button. */
		const INITIAL = { bySession: {} };
		/**
		* Resolve the browser's Host base with the connection carrier's null-origin fallback.
		* @returns the origin this bundle fetches the import route from.
		*/
		function hostBase() {
			const origin = globalThis.location?.origin;
			return origin !== void 0 && origin !== "null" ? origin : "http://dsh.internal";
		}
		function messageOf(error) {
			return error instanceof Error ? error.message : String(error);
		}
		/**
		* Owns one in-flight import per Session and publishes modal state.
		*/
		var SessionLogImportController = class {
			fetcher;
			/** Called after every successful import so the host session list refreshes. */
			onImported;
			/** uSES-safe state source shared by every Session-scoped modal contribution. */
			store = (0, _deepseek_ai_dsh_client_runtime_client.createSnapshotStore)(INITIAL);
			active = /* @__PURE__ */ new Map();
			disposed = false;
			constructor(fetcher = (input, init) => fetch(input, init)) {
				this.fetcher = fetcher;
			}
			/**
			* Import one Session-log ZIP; concurrent gestures for the same Session share one operation.
			* @param sessionId - Session whose header hosts the import affordance.
			* @param file - the exported ZIP archive selected by the user.
			* @param cwd - local workspace directory to stamp onto the imported session,
			*   forwarded to the host as `X-Import-Cwd` (undefined keeps the archive's cwd).
			* @returns after the import settles (success or error state published).
			*/
			import(sessionId, file, cwd) {
				const existing = this.active.get(sessionId);
				if (existing !== void 0) return existing.done;
				if (this.disposed) return Promise.resolve();
				const abort = new AbortController();
				const done = this.run(sessionId, file, cwd, abort.signal).finally(() => {
					this.active.delete(sessionId);
				});
				this.active.set(sessionId, { abort, done });
				return done;
			}
			/**
			* Open the import dialog for one Session without starting an import.
			* @param sessionId - Session whose modal opens.
			*/
			open(sessionId) {
				if (this.disposed) return;
				const current = this.store.getSnapshot().bySession[String(sessionId)];
				if (current !== void 0 && (current.open || current.status === "importing")) return;
				this.publish(sessionId, { open: true, status: "idle", error: null, code: null, result: null });
			}
			/**
			* Close one Session's dialog without cancelling an in-flight import.
			* @param sessionId - Session whose modal closes.
			*/
			dismiss(sessionId) {
				const current = this.store.getSnapshot().bySession[String(sessionId)];
				if (current === void 0 || !current.open) return;
				this.publish(sessionId, { ...current, open: false });
			}
			/**
			* Abort active fetches and reach quiescence.
			* @returns after every active operation settles.
			*/
			async dispose() {
				this.disposed = true;
				const active = [...this.active.values()];
				for (const operation of active) operation.abort.abort();
				await Promise.allSettled(active.map((operation) => operation.done));
			}
			async run(sessionId, file, cwd, signal) {
				this.publish(sessionId, { open: true, status: "importing", error: null, code: null, result: null });
				try {
					const url = new URL("/api/session.import", hostBase());
					const headers = { "content-type": "application/zip" };
					if (cwd !== void 0 && cwd !== "") headers["x-import-cwd"] = cwd;
					const response = await this.fetcher(url, {
						method: "POST",
						headers,
						body: file,
						signal
					});
					let payload;
					try {
						payload = await response.json();
					} catch {
						payload = null;
					}
					if (!response.ok || payload === null || payload.ok !== true) {
						const error = new Error(payload?.error ?? `Import failed: HTTP ${response.status}`);
						error.code = payload?.code;
						throw error;
					}
					this.onImported?.();
					const open = this.store.getSnapshot().bySession[String(sessionId)]?.open ?? true;
					this.publish(sessionId, { open, status: "success", error: null, code: null, result: payload.value });
				} catch (error) {
					if (signal.aborted) return;
					const open = this.store.getSnapshot().bySession[String(sessionId)]?.open ?? true;
					this.publish(sessionId, { open, status: "error", error: messageOf(error), code: error?.code ?? null, result: null });
				}
			}
			publish(sessionId, entry) {
				this.store.update((state) => {
					state.bySession = { ...state.bySession, [String(sessionId)]: entry };
				});
			}
		};
		//#endregion
		//#region lib/types/client/Dialog.js
		/**
		* Modal reporting one import's progress, result, or failure.
		* @param props - Session runtime, bound controller state, actions, and localized copy.
		* @returns the modal portal contribution.
		*/
		function SessionLogImportDialog({ sessionId, useSessionLogImport, dismiss, request, t, defaultCwd }) {
			const entry = useSessionLogImport((state) => state.bySession[String(sessionId)]);
			const status = entry?.status;
			const open = entry?.open === true;
			const error = status === "error" ? localizeError(entry?.code, entry?.error, t) : null;
			const result = entry?.result;
			const dragging = react.useState(false);
			const fileRef = react.useRef(null);
			const [cwd, setCwd] = react.useState(defaultCwd ?? "");
			const onDragOver = (event) => {
				event.preventDefault();
				dragging[1](true);
			};
			const onDragLeave = () => {
				dragging[1](false);
			};
			const onDrop = (event) => {
				event.preventDefault();
				dragging[1](false);
				const file = event.dataTransfer?.files?.[0];
				if (file !== void 0) request(sessionId, file, cwd);
			};
			const onPick = (event) => {
				const file = event.target.files?.[0];
				if (file !== void 0) request(sessionId, file, cwd);
				event.target.value = "";
			};
			return (0, react_jsx_runtime.jsxs)(_deepseek_ai_dsh_client_ui_primitives.Modal, {
				open,
				onClose: () => {
					dismiss(sessionId);
				},
				title: status === "importing" ? t("dialog.importingTitle") : status === "success" ? t("dialog.successTitle") : status === "error" ? t("dialog.errorTitle") : t("dialog.title"),
				description: status === "importing" ? t("dialog.importingDescription") : status === "success" ? successDescription(result, t) : status === "error" ? error ?? t("dialog.importFailed") : t("dialog.description"),
				closeLabel: t("dialog.close"),
				footer: (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.Button, {
					variant: "primary",
					onClick: () => {
						dismiss(sessionId);
					},
					children: t("dialog.close")
				}),
				children: (status === "idle" || status === void 0) ? (0, react_jsx_runtime.jsxs)("div", {
					className: "dshImportBody",
					children: [
						(0, react_jsx_runtime.jsxs)("label", {
							className: "dshImportCwdLabel",
							children: [
								(0, react_jsx_runtime.jsx)("span", { children: t("dialog.cwdLabel") }),
								(0, react_jsx_runtime.jsx)("input", {
									type: "text",
									className: "dshImportCwd",
									value: cwd,
									placeholder: t("dialog.cwdPlaceholder"),
									onChange: (event) => {
										setCwd(event.target.value);
									}
								})
							]
						}),
						(0, react_jsx_runtime.jsxs)("div", {
							className: "dshImportDrop" + (dragging[0] ? " dshImportDropActive" : ""),
							onDragOver,
							onDragLeave,
							onDrop,
							children: [
								(0, react_jsx_runtime.jsx)("span", { children: t("dialog.dropHint") }),
								(0, react_jsx_runtime.jsx)("input", {
									type: "file",
									ref: fileRef,
									accept: ".zip,application/zip",
									style: { display: "none" },
									onChange: onPick
								}),
								(0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.Button, {
									variant: "secondary",
									onClick: () => {
										fileRef.current?.click();
									},
									children: t("dialog.pick")
								})
							]
						})
					]
				}) : void 0
			});
		}
		/**
		* Map a host structured error code to localized copy; unknown codes fall
		* back to the raw message.
		* @param code - the host ImportError code, when present.
		* @param raw - the raw host error message.
		* @param t - the namespace translate.
		* @returns localized error copy.
		*/
		function localizeError(code, raw, t) {
			switch (code) {
				case "DUPLICATE_SESSION": return t("error.duplicateSession");
				case "UNSUPPORTED_VERSION": return t("error.unsupportedVersion");
				case "MISSING_ROOT_LOG": return t("error.missingRootLog");
				case "BAD_ARCHIVE": return t("error.badArchive");
				case "EXPAND_LIMIT": return t("error.expandLimit");
				case "INVALID_LOG": return t("error.invalidLog");
				default: return raw ?? t("dialog.importFailed");
			}
		}
		/**
		* Human-readable success copy from one import result.
		* @param result - the host's ImportArchiveResult.
		* @param t - the namespace translate.
		* @returns localized success text.
		*/
		function successDescription(result, t) {
			if (result === null || result === void 0) return t("dialog.successDescription");
			const sessions = Array.isArray(result.sessions) ? result.sessions.length : 0;
			const media = typeof result.media === "number" ? result.media : 0;
			const skipped = typeof result.mediaSkipped === "number" ? result.mediaSkipped : 0;
			const base = t("dialog.successSummary", { sessions: String(sessions), media: String(media) });
			return skipped > 0 ? `${base} ${t("dialog.mediaSkipped", { count: String(skipped) })}` : base;
		}
		//#endregion
		//#region lib/types/client/HeaderAction.js
		/**
		* Render the Session Header import capsule and its shared result dialog.
		* @param props - Session runtime, import controller, and localized dialog copy.
		* @returns the persistent Header action and Session-scoped dialog.
		*/
		function SessionLogImportHeaderAction(props) {
			const { sessionId, useSessionLogImport, useSessions, request, open } = props;
			const busy = useSessionLogImport((state) => state.bySession[String(sessionId)])?.status === "importing";
			const cwd = useSessions((state) => state.byId[sessionId]?.cwd);
			return (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				(0, react_jsx_runtime.jsxs)("button", {
					type: "button",
					className: "dshImportButton",
					disabled: busy,
					"aria-busy": busy,
					onClick: () => {
						open(sessionId);
					},
					children: [
						(0, react_jsx_runtime.jsx)("span", { children: "Import log" }),
						(0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.IconPaperclipOutline16, { size: 12 })
					]
				}),
				(0, react_jsx_runtime.jsx)(SessionLogImportDialog, { ...props, defaultCwd: cwd })
			] });
		}
		//#endregion
		//#region CSS
		const css = ".dshImportButton{border:1px solid var(--dsw-alias-border-l2);min-width:111px;height:32px;color:var(--dsw-alias-label-primary);font-family:var(--dsw-font-family);cursor:pointer;background:0 0;border-radius:18px;justify-content:center;align-items:center;gap:4px;padding:6px 12px;font-size:13px;font-weight:400;line-height:20px;display:inline-flex}.dshImportButton:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}.dshImportButton:disabled{color:var(--dsw-alias-label-dimmed);cursor:wait}.dshImportButton span,.dshImportButton svg{flex:none}.dshImportButton span{white-space:nowrap}.dshImportBody{display:flex;flex-direction:column;gap:12px;margin-top:8px}.dshImportCwdLabel{display:flex;flex-direction:column;gap:6px;font-size:12px;color:var(--dsw-alias-label-secondary);font-family:var(--dsw-font-family)}.dshImportCwd{width:100%;box-sizing:border-box;height:32px;padding:6px 10px;font-size:13px;font-family:var(--dsw-font-family);color:var(--dsw-alias-label-primary);background:var(--dsw-alias-input-bg,transparent);border:1px solid var(--dsw-alias-border-l2);border-radius:6px}.dshImportCwd:focus{outline:none;border-color:var(--dsw-alias-accent)}.dshImportDrop{border:1px dashed var(--dsw-alias-border-l2);border-radius:8px;padding:20px 16px;display:flex;flex-direction:column;gap:10px;align-items:center;justify-content:center;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:20px;text-align:center}.dshImportDropActive{border-color:var(--dsw-alias-accent);background:var(--dsw-alias-interactive-bg-hover)}";
		const tagId = "dsh-session-log-import/HeaderAction.module.css";
		if (typeof document !== "undefined" && document.querySelector("style[data-plugin-css=" + JSON.stringify(tagId) + "]") === null) {
			const tag = document.createElement("style");
			tag.dataset.plugin = "dsh-session-log-import";
			tag.dataset.pluginCss = tagId;
			tag.textContent = css;
			document.head.appendChild(tag);
		}
		//#endregion
		//#region lib/types/client/locales.js
		/** Locale namespace owned by Session import browser feedback. */
		const NS = "session-log-import";
		/** Simplified-Chinese Session import strings. */
		const zh = {
			"dialog.title": "导入 Session 日志",
			"dialog.description": "选择或拖入由「Session log」导出的 ZIP 文件，导入后会出现在会话列表中。",
			"dialog.cwdLabel": "导入到工作目录",
			"dialog.cwdPlaceholder": "例如 F:\\D09_NK31300（留空则使用 ZIP 内的目录）",
			"dialog.dropHint": "把 ZIP 文件拖到这里",
			"dialog.pick": "选择文件…",
			"dialog.importingTitle": "正在导入 Session 日志",
			"dialog.importingDescription": "正在解析 ZIP 并把根 Session、子 Session 与附件写入本地会话存储。",
			"dialog.successTitle": "Session 日志导入完成",
			"dialog.successDescription": "会话已导入，可在会话列表中继续对话。",
			"dialog.successSummary": "已导入 {sessions} 个会话和 {media} 个附件。",
			"dialog.mediaSkipped": "有 {count} 个附件未能导入。",
			"dialog.errorTitle": "Session 日志导入失败",
			"dialog.close": "关闭",
			"dialog.importFailed": "无法导入 Session 日志。",
			"error.duplicateSession": "会话已存在于本机：请先恢复该会话而不是重复导入。",
			"error.unsupportedVersion": "该日志的格式版本不受支持，请使用匹配的版本导出后重试。",
			"error.missingRootLog": "ZIP 内没有 session.jsonl，不是有效的导出文件。",
			"error.badArchive": "ZIP 无法解析或已损坏。",
			"error.expandLimit": "ZIP 解压后体积超过安全上限，已拒绝。",
			"error.invalidLog": "会话日志内容无效或缺失关键字段。"
		};
		/** English Session import strings. */
		const en = {
			"dialog.title": "Import Session log",
			"dialog.description": "Choose or drop a ZIP exported by the Session log button; it will appear in the session list after import.",
			"dialog.cwdLabel": "Import into workspace",
			"dialog.cwdPlaceholder": "e.g. F:\\D09_NK31300 (leave empty to keep the ZIP's directory)",
			"dialog.dropHint": "Drop the ZIP file here",
			"dialog.pick": "Choose file…",
			"dialog.importingTitle": "Importing Session log",
			"dialog.importingDescription": "Parsing the ZIP and writing the root Session, sub-Sessions, and attachments into the local session store.",
			"dialog.successTitle": "Session log imported",
			"dialog.successDescription": "The Session is imported and available to continue in the session list.",
			"dialog.successSummary": "Imported {sessions} sessions and {media} attachments.",
			"dialog.mediaSkipped": "{count} attachment(s) could not be imported.",
			"dialog.errorTitle": "Session log import failed",
			"dialog.close": "Close",
			"dialog.importFailed": "Could not import the Session log.",
			"error.duplicateSession": "A Session with this id already exists: resume the existing Session instead of importing again.",
			"error.unsupportedVersion": "This log's format version is unsupported; re-export it with a matching version.",
			"error.missingRootLog": "The ZIP does not contain session.jsonl; it is not a valid export.",
			"error.badArchive": "The ZIP cannot be parsed or is corrupted.",
			"error.expandLimit": "The ZIP expands beyond the safe size limit and was rejected.",
			"error.invalidLog": "The session log content is invalid or missing required fields."
		};
		//#endregion
		//#region lib/types/client/index.js
		/** Browser plugin owning Session-log import state and its shared modal. */
		const inject = ["slots", "locale", "sessions"];
		/**
		* Provide the import controller and mount its modal into the Session Header.
		* @param ctx - browser context carrying slots, locale, and sessions services.
		*/
		function apply(ctx) {
			const controller = new SessionLogImportController();
			controller.onImported = () => {
				ctx.sessions?.refresh().catch(() => {});
			};
			ctx.provide("sessionLogImport", controller);
			ctx.effect(() => async () => {
				await controller.dispose();
			}, "session-log-import: browser import lifecycle");
			ctx.effect(() => ctx.locale.register(NS, { zh, en }), "session-log-import: browser dictionaries");
			ctx.slots.inject("conversation.session.header.utilities", () => ctx.slots.register({
				name: "conversation.session.header.utilities",
				id: "session-log-import",
				locale: NS,
				inject: () => ({
					hooks: { sessionLogImport: controller.store },
					request: (sessionId, file, cwd) => controller.import(sessionId, file, cwd),
					open: (sessionId) => {
						controller.open(sessionId);
					},
					dismiss: (sessionId) => {
						controller.dismiss(sessionId);
					}
				})
			}, SessionLogImportHeaderAction));
		}
		//#endregion
		exports.apply = apply;
		exports.inject = inject;
		return module.exports;
	}
});
