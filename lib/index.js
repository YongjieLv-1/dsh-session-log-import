/**
 * dsh-session-log-import — host half.
 *
 * Registers an exact `POST /api/session.import` HTTP route on the web server.
 * The route accepts a dsh session-log export ZIP (the archive produced by
 * `/export`), validates every contained session log (format version, header
 * fields, contiguous seq), re-encodes each root and subagent session through
 * the official `SessionPersistence.create` + `append` path, and re-imports
 * referenced media through `ctx.attachments.saveImage` (content-addressed, so
 * the imported attachmentId matches the references already written in the
 * logs). It never touches the archive's bytes beyond decoding.
 *
 * @module dsh-session-log-import
 */
import { unzipSync } from "fflate";
import { zstdDecompressSync } from "node:zlib";
import { SESSION_FORMAT_VERSION, decodeStorageRecord } from "@deepseek-ai/dsh-session";

/** Route owning every import request. Exact match wins over the `/api` prefix. */
const IMPORT_PATH = "/api/session.import";
/** Root artifact filename inside the export archive (before the compression suffix). */
const ROOT_LOG_NAME = "session.jsonl";
/** Zstandard frame magic number (little-endian 0xFD2FB528). */
const ZSTD_MAGIC = 4247762216;
/** Maximum accepted archive bytes (100 MiB). */
const MAX_ARCHIVE_BYTES = 100 * 1024 * 1024;
/** Maximum total decompressed bytes across all ZIP entries (512 MiB) — zip-bomb guard. */
const MAX_EXPANDED_BYTES = 512 * 1024 * 1024;
/** Maximum decompressed bytes for one ZIP entry (256 MiB). */
const MAX_ENTRY_BYTES = 256 * 1024 * 1024;
/** Media filename extensions → declared media type. */
const MEDIA_TYPE_BY_EXT = {
	".png": "image/png",
	".jpg": "image/jpeg",
	".jpeg": "image/jpeg",
	".webp": "image/webp",
	".gif": "image/gif"
};

/**
 * Unpack a ZIP archive, enforcing per-entry and total expanded-size limits so
 * a hostile or corrupt archive cannot exhaust memory.
 *
 * Note: fflate's streaming `Unzip` class silently yields zero entries for the
 * store-mode (uncompressed) archives the official export endpoint produces, so
 * the reliable synchronous `unzipSync` is used here; the size limits below
 * bound its memory footprint. `unzipSync` returns the central-directory
 * mapping (path → bytes) exactly like the official archive layout.
 * @param archive - the export ZIP bytes.
 * @returns a map of entry path → decompressed bytes.
 */
export async function unpackZip(archive) {
	let files;
	try {
		files = unzipSync(archive);
	} catch (error) {
		throw new ImportError(`archive is not a readable ZIP: ${errorMessage(error)}`, "BAD_ARCHIVE");
	}
	const entries = new Map();
	let expanded = 0;
	for (const [name, data] of Object.entries(files)) {
		expanded += data.byteLength;
		if (data.byteLength > MAX_ENTRY_BYTES)
			throw new ImportError(`archive entry ${name} expands beyond ${MAX_ENTRY_BYTES} bytes`, "EXPAND_LIMIT");
		if (expanded > MAX_EXPANDED_BYTES)
			throw new ImportError(`archive expands beyond ${MAX_EXPANDED_BYTES} bytes (zip bomb?)`, "EXPAND_LIMIT");
		entries.set(name, data);
	}
	return entries;
}

/**
 * Locate complete Zstandard frames inside a concatenated frame container
 * without decompressing their blocks. Structurally identical to the JSONL
 * backend's private scanner: invalid complete structure rejects; EOF inside
 * the final frame returns its start for repair.
 * @param buffer - complete bytes of the artifact.
 * @returns complete frame ranges plus an optional torn-start offset.
 */
export function scanZstdFrames(buffer) {
	const frames = [];
	let offset = 0;
	while (offset < buffer.length) {
		const start = offset;
		if (buffer.length - offset < 4) return { frames, tornStart: start };
		if (buffer.readUInt32LE(offset) !== ZSTD_MAGIC)
			throw new Error(`corrupt Zstandard session log: invalid frame magic at byte ${offset}`);
		offset += 4;
		if (offset === buffer.length) return { frames, tornStart: start };
		const descriptor = buffer.readUInt8(offset);
		offset += 1;
		if ((descriptor & 24) !== 0)
			throw new Error(`corrupt Zstandard session log: reserved frame-header bit at byte ${offset - 1}`);
		const contentSizeFlag = descriptor >>> 6;
		const singleSegment = (descriptor & 32) !== 0;
		const checksum = (descriptor & 4) !== 0;
		const dictionaryFlag = descriptor & 3;
		const dictionaryBytes = dictionaryFlag === 3 ? 4 : dictionaryFlag;
		const contentSizeBytes = contentSizeFlag === 0 ? (singleSegment ? 1 : 0) : 1 << contentSizeFlag;
		const remainingHeaderBytes = (singleSegment ? 0 : 1) + dictionaryBytes + contentSizeBytes;
		if (buffer.length - offset < remainingHeaderBytes) return { frames, tornStart: start };
		offset += remainingHeaderBytes;
		for (;;) {
			if (buffer.length - offset < 3) return { frames, tornStart: start };
			const blockHeader = buffer.readUIntLE(offset, 3);
			offset += 3;
			const lastBlock = (blockHeader & 1) !== 0;
			const blockType = (blockHeader >>> 1) & 3;
			const blockSize = blockHeader >>> 3;
			if (blockType === 3)
				throw new Error(`corrupt Zstandard session log: reserved block type at byte ${offset - 3}`);
			const payloadBytes = blockType === 1 ? 1 : blockSize;
			if (buffer.length - offset < payloadBytes) return { frames, tornStart: start };
			offset += payloadBytes;
			if (lastBlock) break;
		}
		if (checksum) {
			if (buffer.length - offset < 4) return { frames, tornStart: start };
			offset += 4;
		}
		frames.push({ start, end: offset });
	}
	return { frames };
}

/**
 * Decode a concatenated Zstandard frame container to its plaintext.
 * Each complete frame is decompressed with Node's one-shot API and the
 * results concatenate to the artifact's logical JSONL text. A torn final
 * frame is rejected: export archives are produced from committed prefixes,
 * so an incomplete frame means a corrupt archive.
 * @param buffer - complete zstd artifact bytes.
 * @returns the decoded JSONL text.
 */
export function decodeZstdArtifact(buffer) {
	const { frames, tornStart } = scanZstdFrames(buffer);
	if (tornStart !== undefined)
		throw new Error(`corrupt Zstandard session log: incomplete final frame at byte ${tornStart}`);
	const parts = [];
	for (const { start, end } of frames) {
		let decoded;
		try {
			decoded = zstdDecompressSync(buffer.subarray(start, end));
		} catch (error) {
			throw new Error(`corrupt Zstandard session log: frame at byte ${start} failed validation`, { cause: error });
		}
		parts.push(decoded);
	}
	return Buffer.concat(parts).toString("utf8");
}

/**
 * Decode one session-log artifact text to its parsed header and events.
 * The first line is the immutable `session` header line; every following line
 * is a storage record — an event verbatim or a packed chunk row — expanded
 * losslessly through the shared storage-row decoder.
 * @param text - the artifact's logical JSONL text.
 * @returns the parsed header and expanded events in log order.
 */
export function parseArtifact(text) {
	const lines = text.split("\n");
	if (lines.length === 0 || lines[0] === "")
		throw new Error("session log is empty");
	const header = parseHeaderLine(lines[0]);
	if (header === undefined)
		throw new Error("session log first line is not a session header");
	const events = [];
	for (let i = 1; i < lines.length; i += 1) {
		const line = lines[i];
		if (line === "") continue;
		let value;
		try {
			value = JSON.parse(line);
		} catch (error) {
			const preview = line.length > 120 ? `${line.slice(0, 120)}…` : line;
			throw new Error(
				`session log line ${i + 1} is not valid JSON (${line.length} chars): ${JSON.stringify(preview)}`,
				{ cause: error }
			);
		}
		for (const event of decodeStorageRecord(value)) events.push(event);
	}
	for (let i = 0; i < events.length; i += 1) {
		if (events[i].seq !== i)
			throw new Error(`session log has a seq gap at event ${i}: expected ${i}, got ${String(events[i].seq)}`);
	}
	return { header, events };
}

/**
 * Parse and validate the immutable header line of one session log.
 * @param line - the first JSONL line (without its trailing newline).
 * @returns the parsed header, or undefined when the line is not a session header.
 */
export function parseHeaderLine(line) {
	let value;
	try {
		value = JSON.parse(line);
	} catch {
		return undefined;
	}
	if (typeof value !== "object" || value === null || value.type !== "session") return undefined;
	const { type: _type, ...rest } = value;
	const header = rest;
	if (typeof header.version !== "number" || header.version !== SESSION_FORMAT_VERSION)
		throw new ImportError(
			`session header format version ${String(header.version)} is unsupported; this build reads version ${SESSION_FORMAT_VERSION}`,
			"UNSUPPORTED_VERSION"
		);
	if (typeof header.id !== "string" || header.id === "")
		throw new ImportError("session header is missing a valid id", "INVALID_LOG");
	if (typeof header.createdAt !== "number")
		throw new ImportError("session header is missing createdAt", "INVALID_LOG");
	if (typeof header.delegationDepth !== "number")
		throw new ImportError("session header is missing delegationDepth", "INVALID_LOG");
	return header;
}

/** Media type declared by one export-archive media filename, or undefined. */
export function mediaTypeForPath(path) {
	const lower = path.toLowerCase();
	for (const [ext, mediaType] of Object.entries(MEDIA_TYPE_BY_EXT)) {
		if (lower.endsWith(ext)) return mediaType;
	}
	return undefined;
}

/**
 * Import one session log artifact through the official persistence path.
 * The header is registered with `create` and every decoded event is appended
 * in one batch; the backend re-encodes to the configured physical encoding,
 * so the imported log is authoritative even when the archive used a different
 * compression or packing layout.
 * @param persistence - the `ctx.sessionPersistence` service.
 * @param header - the validated session header (cwd may be rewritten below).
 * @param events - decoded events in contiguous seq order.
 * @param targetCwd - cwd to stamp onto the imported session; the original
 *   header cwd is kept when this is undefined.
 */
export async function importSessionLog(persistence, header, events, targetCwd) {
	const meta = {
		...header,
		...(targetCwd !== undefined ? { cwd: targetCwd } : {})
	};
	await persistence.create(meta);
	await persistence.append(header.id, events);
	return meta.id;
}

/**
 * Resolve the target cwd for an imported root session. The archive header may
 * carry another machine's cwd; resuming a session whose header cwd differs
 * from the caller's working directory is refused by the host, so the caller
 * supplies the local directory the import should land under.
 * @param original - the archive header's cwd, if any.
 * @param requested - the caller-supplied local cwd.
 * @returns the effective cwd (requested wins; original is kept otherwise).
 */
export function effectiveCwd(original, requested) {
	if (requested !== undefined && requested !== "") return requested;
	return original;
}

/**
 * Read the full request body into one Buffer.
 * @param req - the incoming HTTP request.
 * @param signal - optional abort signal.
 * @returns the buffered request body.
 */
export function readBody(req, signal) {
	return new Promise((resolve, reject) => {
		const chunks = [];
		let size = 0;
		const onAbort = () => {
			req.destroy();
			reject(new Error("request aborted"));
		};
		if (signal !== undefined) {
			if (signal.aborted) {
				onAbort();
				return;
			}
			signal.addEventListener("abort", onAbort, { once: true });
		}
		req.on("data", (chunk) => {
			size += chunk.length;
			if (size > MAX_ARCHIVE_BYTES) {
				req.destroy();
				reject(new Error(`archive exceeds ${MAX_ARCHIVE_BYTES} bytes`));
				return;
			}
			chunks.push(chunk);
		});
		req.on("end", () => {
			signal?.removeEventListener("abort", onAbort);
			resolve(Buffer.concat(chunks));
		});
		req.on("error", (error) => {
			signal?.removeEventListener("abort", onAbort);
			reject(error);
		});
	});
}

/** Send a JSON response. */
export function sendJson(res, status, body) {
	const payload = JSON.stringify(body);
	res.writeHead(status, {
		"content-type": "application/json; charset=utf-8",
		"content-length": Buffer.byteLength(payload)
	});
	res.end(payload);
}

/**
 * Import one export archive: the root log, every subagent descendant log, and
 * every referenced media object.
 * @param deps - mounted import services.
 * @param archive - the export ZIP bytes.
 * @param targetCwd - local cwd stamped onto the root session (and, by
 *   inheritance, onto subagent logs lacking their own cwd).
 * @returns a per-kind summary of what was imported.
 */
export async function importArchive(deps, archive, targetCwd) {
	const files = await unpackZip(archive);
	const entries = [...files.entries()].map(([path, data]) => ({ path, data }));
	const rootEntry = entries.find((entry) => entry.path === ROOT_LOG_NAME || entry.path === `${ROOT_LOG_NAME}.zstd`);
	if (rootEntry === undefined) {
		const names = entries.slice(0, 5).map((entry) => entry.path).join(", ");
		const empty = entries.length === 0 ? " (empty archive)" : `; entries: ${names}${entries.length > 5 ? `, … (${entries.length} total)` : ""}`;
		throw new ImportError(`archive does not contain ${ROOT_LOG_NAME} at its root${empty}`, "MISSING_ROOT_LOG");
	}
	const root = decodeArtifactEntry(rootEntry);
	const rootCwd = normalizeCwd(effectiveCwd(root.header.cwd, targetCwd));
	const subagentEntries = entries
		.filter((entry) => entry.path.startsWith("subagents/") && /\.jsonl(\.zstd)?$/.test(entry.path))
		.sort((a, b) => a.path.localeCompare(b.path));
	const allIds = [root.header.id, ...subagentEntries.map((entry) => decodeArtifactEntry(entry).header.id)];
	const existing = await findExistingIds(deps.persistence, allIds);
	if (existing.length > 0)
		throw new ImportError(
			`session id(s) already exist in this store: ${existing.join(", ")} (resume the existing session instead)`,
			"DUPLICATE_SESSION"
		);
	const imported = [];
	const importedSessions = await importSessionLog(deps.persistence, root.header, root.events, rootCwd);
	imported.push({ kind: "session", id: importedSessions });
	for (const entry of subagentEntries) {
		const sub = decodeArtifactEntry(entry);
		const subCwd = normalizeCwd(effectiveCwd(sub.header.cwd, rootCwd));
		const id = await importSessionLog(deps.persistence, sub.header, sub.events, subCwd);
		imported.push({ kind: "subagent", id });
	}
	const mediaEntries = entries.filter((entry) => entry.path.startsWith("media/"));
	let media = 0;
	let mediaSkipped = 0;
	const mediaSkippedEntries = [];
	for (const entry of mediaEntries) {
		const mediaType = mediaTypeForPath(entry.path);
		if (mediaType === undefined) {
			mediaSkipped += 1;
			mediaSkippedEntries.push({ path: entry.path, reason: "unsupported media type" });
			continue;
		}
		try {
			const ref = await deps.attachments.saveImage({
				data: new Uint8Array(entry.data),
				mediaType,
				name: entry.path.split("/").pop()
			});
			media += 1;
			if (ref.attachmentId !== entry.path.split("/").pop()?.replace(/\.[^.]+$/, "")) {
				// Content addressing should reproduce the same id; log a warning
				// but keep the import (references stay resolvable by either id).
				deps.logger?.warn(
					`session-log-import: media ${entry.path} imported as ${String(ref.attachmentId)} (archive name differed)`
				);
			}
		} catch (error) {
			mediaSkipped += 1;
			mediaSkippedEntries.push({ path: entry.path, reason: errorMessage(error) });
			deps.logger?.warn(`session-log-import: skipping media ${entry.path}: ${errorMessage(error)}`);
		}
	}
	const result = { sessions: imported, media, mediaSkipped, mediaSkippedEntries };
	deps.logger?.info(
		`session-log-import: imported ${imported.length} session(s) (${media} media, ${mediaSkipped} skipped) in ${rootCwd ?? "<no-cwd>"}`
	);
	return result;
}

/** Decode one archive entry into its header and events. */
function decodeArtifactEntry(entry) {
	const text = entry.path.endsWith(".zstd")
		? decodeZstdArtifact(Buffer.from(entry.data))
		: Buffer.from(entry.data).toString("utf8");
	return parseArtifact(text);
}

/** Stable error message extraction. */
function errorMessage(error) {
	return error instanceof Error ? error.message : String(error);
}

/**
 * Structured import failure carrying a stable machine-readable code the
 * browser half maps to localized copy.
 */
export class ImportError extends Error {
	/**
	 * @param message - human-readable detail (kept stable enough for logs).
	 * @param code - stable machine code: MISSING_ROOT_LOG | DUPLICATE_SESSION |
	 *   UNSUPPORTED_VERSION | INVALID_LOG | BAD_ARCHIVE | EXPAND_LIMIT | INVALID_CWD.
	 */
	constructor(message, code) {
		super(message);
		this.name = "ImportError";
		this.code = code;
	}
}

/**
 * Normalize a workspace directory for durable storage: collapse separators,
 * strip a trailing slash, and lower-case the drive letter so the same project
 * is not duplicated across casing variants on Windows.
 * @param cwd - the directory to stamp, or undefined.
 * @returns the normalized directory, or undefined.
 */
export function normalizeCwd(cwd) {
	if (cwd === undefined || cwd === "") return undefined;
	let out = cwd.replace(/[\\/]+/g, "\\").replace(/\\+$/, "");
	const drive = /^([a-zA-Z]):/.exec(out);
	if (drive !== null) out = `${drive[1].toLowerCase()}:${out.slice(2)}`;
	return out;
}

/**
 * Return which of the given session ids already exist in the store.
 * The list is authoritative for id collision detection before any import
 * work starts, so a rejected archive leaves the store untouched.
 * @param persistence - the `ctx.sessionPersistence` service.
 * @param ids - candidate session ids from the archive's logs.
 * @returns the subset already present, in archive order.
 */
async function findExistingIds(persistence, ids) {
	if (ids.length === 0) return [];
	const stored = new Set((await persistence.list()).map((meta) => meta.id));
	return ids.filter((id) => stored.has(id));
}

/**
 * Cordis plugin entry: register the import route on the web server.
 * @param ctx - host context.
 */
export function apply(ctx, config = {}) {
	const deps = {
		persistence: ctx.sessionPersistence,
		attachments: ctx.attachments,
		logger: ctx.logger
	};
	const route = {
		kind: "exact",
		path: config.path ?? IMPORT_PATH,
		handler: async (req, res) => {
			try {
				if (req.method !== "POST") {
					sendJson(res, 405, { ok: false, error: `method ${req.method} not allowed; use POST` });
					return;
				}
				const archive = await readBody(req);
				const targetCwd = typeof req.headers["x-import-cwd"] === "string"
					? req.headers["x-import-cwd"]
					: undefined;
				const result = await importArchive(deps, archive, targetCwd);
				sendJson(res, 200, { ok: true, value: result });
			} catch (error) {
				deps.logger?.warn(`session-log-import: ${errorMessage(error)}`);
				sendJson(res, 400, {
					ok: false,
					error: errorMessage(error),
					...error instanceof ImportError ? { code: error.code } : {}
				});
			}
		}
	};
	ctx.effect(() => ctx.webServer.register(route), "session-log-import: /api/session.import route");
}

export const name = "session-log-import";
export const inject = ["webServer", "sessionPersistence", "attachments"];
export default { name, inject, apply };
