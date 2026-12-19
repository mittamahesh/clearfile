import { WorkspaceConflictError } from "@clearfile/db";
import type { DemoRuntime } from "@clearfile/workflows";
import { isLiveMode, LiveUnavailableError } from "./live-mode";
import { openLive } from "./live-workspace";
import { getWorkspace } from "./runtime";

export interface WithWorkspaceOptions<T> {
  /**
   * Turns a lost race into the answer the person sees (the error's own plain sentence is passed
   * in). Without it a lost race throws {@link WorkspaceConflictError}.
   */
  onConflict?: (message: string) => T;
  /**
   * How many times a lost race may run `fn` again on the newer state. Only for work with no
   * effect outside the workspace (the sign-in audit entries): a re-run does everything again, so
   * an AI read or a drafted message must never ask for it.
   */
  retries?: number;
  /**
   * Turns "the saved office cannot be reached" into the answer the person sees (one of the app's
   * own fixed sentences). Nothing was changed. Without it the error is thrown.
   */
  onUnavailable?: (message: string) => T;
}

/**
 * Runs one change on the workspace and saves it. This is how every action that writes goes
 * through.
 *
 * Demo: `fn` runs on the shared in-memory workspace, as it always did. There is nothing to save.
 *
 * Live: `fn` runs on a fresh copy of the saved office. If it returns, the copy is saved with
 * compare-and-swap; if someone else saved first the save is refused and none of this change is
 * kept (see docs/decisions/0014). If `fn` throws, nothing is saved. A request that changed nothing
 * saves nothing.
 */
export async function withWorkspace<T>(
  fn: (rt: DemoRuntime) => T | Promise<T>,
  options: WithWorkspaceOptions<T> = {},
): Promise<T> {
  if (!isLiveMode()) return fn(await getWorkspace());
  try {
    for (let attempt = 0; ; attempt += 1) {
      const opened = await openLive();
      const result = await fn(opened.rt);
      try {
        await opened.commit();
        return result;
      } catch (error) {
        if (!(error instanceof WorkspaceConflictError)) throw error;
        if (attempt < (options.retries ?? 0)) continue;
        if (options.onConflict === undefined) throw error;
        return options.onConflict(error.message);
      }
    }
  } catch (error) {
    if (error instanceof LiveUnavailableError && options.onUnavailable !== undefined) {
      return options.onUnavailable(error.message);
    }
    throw error;
  }
}
