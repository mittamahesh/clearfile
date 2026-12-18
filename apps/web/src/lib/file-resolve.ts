import type { WorkflowContext } from "@clearfile/workflows";

/** "48 Oak Ave" becomes "48-oak-ave", the same slug the Files screens put in their links. */
export function fileSlug(address: string): string {
  return address
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Finds the workspace file a link points at. A link may carry the file's id ("file-48-oak")
 * or the address slug ("48-oak-ave"). Anything else is not a file: the caller shows "not found".
 */
export function resolveFileId(ctx: WorkflowContext, param: string): string | null {
  const match = ctx.store.files
    .list(ctx.tenantId)
    .find((file) => file.id === param || fileSlug(file.address) === param);
  return match?.id ?? null;
}
