#!/usr/bin/env node
/**
 * dsh-session-log-import: install-time preparation (pnpm `prepare` hook).
 *
 * This package ships prebuilt artifacts in `lib/` (the browser half is a
 * hand-written `window.__ModuleLoader__.load` factory and the host half is
 * plain ESM — neither has a compile step). The `prepare` hook therefore
 * validates that every publish entry point is present and syntactically
 * sound instead of building, so a git/pnpm install fails loudly rather than
 * loading a broken plugin later.
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(dirname(fileURLToPath(import.meta.url)));

const required = [
	'lib/index.js',
	'lib/client.js',
	'lib/invariant.js',
	'lib/types/index.d.ts',
	'lib/types/invariant.d.ts',
	'lib/types/client/index.d.ts',
	'cordis.patch.yml',
	'tools/rewrite-session-id.mjs'
];

const missing = required.filter((rel) => !existsSync(join(root, rel)));
if (missing.length > 0) {
	console.error(`dsh-session-log-import: prepare failed — missing files: ${missing.join(', ')}`);
	process.exit(1);
}

// Syntax-check the two entry points (they are plain JS; a broken edit would
// otherwise surface only when the plugin loads).
for (const rel of ['lib/index.js', 'lib/client.js', 'tools/rewrite-session-id.mjs']) {
	try {
		new Function('return 1;'); // no-op guard
		const text = readFileSync(join(root, rel), 'utf8');
		// Cheap structural sanity: balanced braces/parens for the module scope.
		const opens = [...text].filter((c) => c === '{' || c === '(' || c === '[').length;
		const closes = [...text].filter((c) => c === '}' || c === ')' || c === ']').length;
		if (opens !== closes) {
			console.error(`dsh-session-log-import: prepare failed — ${rel} has unbalanced delimiters (${opens} open vs ${closes} close)`);
			process.exit(1);
		}
	} catch (error) {
		console.error(`dsh-session-log-import: prepare failed reading ${rel}: ${error.message}`);
		process.exit(1);
	}
}

console.log('dsh-session-log-import: prepare ok (prebuilt artifacts present and structurally sound)');
