/** dsh-session-log-import — host invariant companion types. @module dsh-session-log-import/invariant */
import type { Context } from '@deepseek-ai/cordis';
export declare const name: string;
export declare const inject: string[];
export declare const apply: (ctx: Context) => Promise<() => void>;
