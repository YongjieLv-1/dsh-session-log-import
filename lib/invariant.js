/**
 * dsh-session-log-import — host invariants companion.
 * Registers the package name in the shared invariants registry so a foreign
 * import of this plugin fails loud with a stable message instead of silently
 * resolving to nothing.
 * @module dsh-session-log-import/invariant
 */
import { Context } from "@deepseek-ai/cordis";

export const name = "session-log-import-invariant";
export const inject = ["invariants"];

export function apply(ctx) {
	ctx.invariants.register("dsh-session-log-import", install);
}

function install(scope) {
	return () => {};
}
