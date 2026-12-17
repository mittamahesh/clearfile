import { createDemoRuntime, type DemoRuntime } from "@clearfile/workflows";

/**
 * The one in-memory workspace the whole server shares. It lives on globalThis so
 * dev reloads and separate route bundles all see the same instance. It runs on
 * recorded AI answers unless AI_MODE=live is set in the server environment.
 */
const KEY = Symbol.for("clearfile.runtime");
type Holder = { [KEY]?: DemoRuntime };

export function getRuntime(): DemoRuntime {
  const holder = globalThis as Holder;
  holder[KEY] ??= createDemoRuntime({ env: process.env });
  return holder[KEY];
}

/** Drops the shared workspace so the next call starts from the seed again (tests, demo reset). */
export function resetRuntime(): void {
  delete (globalThis as Holder)[KEY];
}
