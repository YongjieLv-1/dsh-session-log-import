/**
 * dsh-session-log-import — host-half type declarations.
 * @module dsh-session-log-import
 */
import type { Context } from '@deepseek-ai/cordis';
import type { SessionPersistence } from '@deepseek-ai/dsh-session-persistence';
import type { AttachmentStore } from '@deepseek-ai/dsh-attachment';
/** One validated session log parsed from an export archive. */
export interface ParsedSessionLog {
    /** Parsed and validated immutable session header (without the `session` line tag). */
    header: Record<string, unknown>;
    /** Expanded events in contiguous seq order (`events[i].seq === i`). */
    events: Array<Record<string, unknown>>;
}
/** Complete Zstandard frame byte range. */
export interface ZstdFrameRange {
    start: number;
    end: number;
}
/** Structural scan of a concatenated Zstandard stream. */
export interface ZstdFrameScan {
    frames: ZstdFrameRange[];
    tornStart?: number;
}
/** One imported session (root or subagent). */
export interface ImportedSession {
    kind: 'session' | 'subagent';
    id: string;
}
/** Result of one archive import. */
export interface ImportArchiveResult {
    sessions: ImportedSession[];
    media: number;
    mediaSkipped: number;
}
/** Dependencies the import route needs. */
export interface ImportDeps {
    persistence: SessionPersistence;
    attachments: AttachmentStore;
    logger?: Pick<Context['logger'], 'warn'>;
}
/** Plugin configuration. */
export interface Config {
    /** Route path owning import POSTs; defaults to `/api/session.import`. */
    path?: string;
}
export declare const IMPORT_PATH: string;
export declare function scanZstdFrames(buffer: Uint8Array): ZstdFrameScan;
export declare function decodeZstdArtifact(buffer: Uint8Array): string;
export declare function parseArtifact(text: string): ParsedSessionLog;
export declare function parseHeaderLine(line: string): Record<string, unknown> | undefined;
export declare function mediaTypeForPath(path: string): string | undefined;
export declare function importSessionLog(persistence: SessionPersistence, header: Record<string, unknown>, events: Array<Record<string, unknown>>, targetCwd?: string): Promise<string>;
export declare function effectiveCwd(original: string | undefined, requested: string | undefined): string | undefined;
export declare function importArchive(deps: ImportDeps, archive: Uint8Array, targetCwd?: string): Promise<ImportArchiveResult>;
export declare const name: string;
export declare const inject: string[];
export declare function apply(ctx: Context, config?: Config): void;
declare const _default: {
    name: string;
    inject: string[];
    apply: typeof apply;
};
export default _default;
