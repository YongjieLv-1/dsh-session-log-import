/**
 * dsh-session-log-import — browser-half type declarations.
 * @module dsh-session-log-import/client
 */
import type { Context } from '@deepseek-ai/cordis';
import type { SnapshotSelectorHook } from '@deepseek-ai/dsh-client-runtime/client';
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
/** Per-session import modal entry. */
export interface ImportEntry {
    open: boolean;
    status: 'idle' | 'importing' | 'success' | 'error';
    error: string | null;
    code: string | null;
    result: ImportArchiveResult | null;
}

/** Structured host failure codes the browser maps to localized copy. */
export type ImportErrorCode =
    | 'MISSING_ROOT_LOG'
    | 'DUPLICATE_SESSION'
    | 'UNSUPPORTED_VERSION'
    | 'INVALID_LOG'
    | 'BAD_ARCHIVE'
    | 'EXPAND_LIMIT';
/** State of the import controller. */
export interface SessionLogImportState {
    bySession: Record<string, ImportEntry>;
}
/** Component inject face of the header slot registration. */
export interface SessionLogImportInject {
    hooks: {
        sessionLogImport: { getSnapshot(): SessionLogImportState; subscribe(listener: () => void): () => void };
    };
    request(sessionId: string, file: File, cwd?: string): Promise<void>;
    open(sessionId: string): void;
    dismiss(sessionId: string): void;
}
export declare const inject: string[];
export declare function apply(ctx: Context): void;
