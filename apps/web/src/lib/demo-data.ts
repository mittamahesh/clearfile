import { getRuntime } from "./runtime";

/**
 * A one-function bridge that only the settlement stub screen still uses (that screen belongs to
 * another work package). It reads the real workspace. Delete this file when the settlement screen
 * stops importing it.
 */
export function fileById(id: string): { id: string; address: string } | undefined {
  const { ctx } = getRuntime();
  const file = ctx.store.files.get(ctx.tenantId, id);
  return file === undefined ? undefined : { id: file.id, address: file.address };
}
