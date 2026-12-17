import { EXTRA_FILES } from "./file-extras";
import { MAPLE } from "./file-maple";
import { BIRCH, CEDAR, ELM, OAK } from "./file-others";
import type { DemoFile } from "./types";

export const FILES: readonly DemoFile[] = [MAPLE, OAK, CEDAR, ELM, BIRCH, ...EXTRA_FILES];

export function fileById(id: string): DemoFile | undefined {
  return FILES.find((file) => file.id === id);
}

export function fileByToken(token: string): DemoFile | undefined {
  return FILES.find((file) => file.statusToken === token);
}
