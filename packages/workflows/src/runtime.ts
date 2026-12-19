import { createGeminiTransport, createLiveTransport, type ModelTransport } from "@clearfile/ai";
import type { Deps, Role, User } from "@clearfile/core";
import { createDemoTransport } from "./demo-recordings";
import { fileSummaries } from "./process-inbound";
import { createDemoWorkspace, type DemoUsers } from "./seed";
import { OutboxSender } from "./sender";
import type { WorkflowContext } from "./state";

export type AiMode = "recorded" | "live";

export interface DemoRuntime {
  ctx: WorkflowContext;
  users: DemoUsers;
  actAs(role: Role): User;
  /** Recorded answers by default; the live gateway only when AI_MODE=live and a key is set. */
  transport: ModelTransport;
  mode: AiMode;
  /** Where approved messages go. It keeps them and sends nothing. */
  outbox: OutboxSender;
  /** `demo` is the sample workspace in memory; `live` is a saved office (see live-runtime.ts). */
  workspace: "demo" | "live";
}

/**
 * Everything the web app needs, in one call. With no environment set, the demo works offline
 * on recorded answers. The key is only ever read by the live transport itself.
 */
export function createDemoRuntime(
  options: { env?: Record<string, string | undefined>; deps?: Deps } = {},
): DemoRuntime {
  const env = options.env ?? process.env;
  const workspace = createDemoWorkspace(options.deps);
  const gemini = env.AI_PROVIDER === "gemini";
  const live =
    env.AI_MODE === "live" && Boolean(gemini ? env.GEMINI_API_KEY : env.MODELGATE_API_KEY);
  const transport = live
    ? gemini
      ? createGeminiTransport({ env })
      : createLiveTransport({ env })
    : createDemoTransport(fileSummaries(workspace.ctx));
  return {
    ctx: workspace.ctx,
    users: workspace.users,
    actAs: workspace.actAs,
    transport,
    mode: live ? "live" : "recorded",
    outbox: new OutboxSender(workspace.ctx.deps),
    workspace: "demo",
  };
}
