#!/usr/bin/env node
/**
 * dsh-session-log-import: safe session-id rewrite tool.
 *
 * Re-exports an official Session-log ZIP under a NEW root session id so the
 * archive can be imported into a machine that already has the original
 * session (local testing of the import flow, or restoring a copy alongside
 * the original). Only the root header line's `id` (and, if present, the
 * `title`) change; subagent logs and media are copied verbatim, and every
 * descendant log's `parentSession` is rewritten to the new id.
 *
 * Usage:
 *   node rewrite-session-id.mjs <input.zip> <new-id> [output.zip]
 *
 * Example:
 *   node rewrite-session-id.mjs session.zip session-abc123-copy session-copy.zip
 */
import { readFile, writeFile } from 'node:fs/promises';
import { unzipSync, zipSync, strToU8 } from 'fflate';

const [, , input, newId, output] = process.argv;
if (input === undefined || newId === undefined) {
	console.error('usage: node rewrite-session-id.mjs <input.zip> <new-id> [output.zip]');
	process.exit(2);
}
const outPath = output ?? input.replace(/\.zip$/i, '') + '-copy.zip';
if (!/^[A-Za-z0-9_-]{1,80}$/.test(newId)) {
	console.error(`invalid new id: ${JSON.stringify(newId)} (use letters/digits/_- only)`);
	process.exit(2);
}

const archive = await readFile(input);
const files = unzipSync(archive);

/** Rewrite the id/parentSession of one JSONL text. */
function rewrite(text, id, parent) {
	const lines = text.split('\n');
	const header = JSON.parse(lines[0]);
	header.id = id;
	if (parent !== undefined) header.parentSession = parent;
	lines[0] = JSON.stringify(header);
	return lines.join('\n');
}

const rootPath = Object.keys(files).find((p) => p === 'session.jsonl' || p === 'session.jsonl.zstd');
if (rootPath === undefined) {
	console.error(`input is not a session-log ZIP: no session.jsonl entry (entries: ${Object.keys(files).join(', ')})`);
	process.exit(1);
}
let oldId;
try {
	oldId = JSON.parse(new TextDecoder().decode(files[rootPath]).split('\n', 1)[0]).id;
} catch {
	console.error('could not read root header id');
	process.exit(1);
}

const out = {};
for (const [path, data] of Object.entries(files)) {
	const isRoot = path === rootPath;
	const isSub = path.startsWith('subagents/') && /\.jsonl(\.zstd)?$/.test(path);
	if (isRoot) {
		out[path] = strToU8(rewrite(new TextDecoder().decode(data), newId));
	} else if (isSub) {
		const text = new TextDecoder().decode(data);
		out[path] = strToU8(rewrite(text, undefined, newId));
	} else {
		out[path] = data; // media or other entries verbatim
	}
}
await writeFile(outPath, Buffer.from(zipSync(out)));
console.log(`rewrote ${rootPath}: ${oldId} → ${newId}`);
console.log(`wrote ${outPath} (${Object.keys(out).length} entries)`);
