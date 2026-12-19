import type { Role, User } from "./schemas";

export const ACTIONS = [
  "file:create",
  "file:read",
  "file:advance",
  "document:upload",
  "requirement:update",
  "requirement:waive",
  "queue:read",
  "draft:create",
  "draft:approve",
  "draft:send",
  "settlement:signoff",
  "money:prepare",
  "money:callback",
  "money:approve",
  "payoff:enter",
  "audit:read",
  "status:read",
] as const;

export type Action = (typeof ACTIONS)[number];

/** What a person is trying to touch. Always carries the tenant; a client link also names a file. */
export interface Resource {
  tenantId: string;
  fileId?: string;
}

const PROCESSOR: Action[] = [
  "file:create",
  "file:read",
  "file:advance",
  "document:upload",
  "requirement:update",
  "queue:read",
  "draft:create",
  "draft:approve",
  "draft:send",
  "money:prepare",
  "money:callback",
  "status:read",
];

const CLOSER: Action[] = [
  ...PROCESSOR,
  "requirement:waive",
  "settlement:signoff",
  "money:approve",
  // The payoff lender, the phone kept for call-backs and the payment instructions decide where
  // money may go, so only the people who approve money enter them.
  "payoff:enter",
  "audit:read",
];

const MANAGER: Action[] = [...CLOSER];

/** A client is a read-only status link. It can do nothing else. */
const CLIENT: Action[] = ["status:read"];

const MATRIX: Record<Role, ReadonlySet<Action>> = {
  processor: new Set(PROCESSOR),
  closer: new Set(CLOSER),
  manager: new Set(MANAGER),
  client: new Set(CLIENT),
};

/**
 * May this user do this action on this resource?
 * Another tenant's resource is always refused. A client link only works for its own file.
 */
export function can(user: User, action: Action, resource: Resource): boolean {
  if (user.tenantId !== resource.tenantId) return false;
  if (!MATRIX[user.role].has(action)) return false;
  if (user.role === "client") {
    return user.fileId !== undefined && user.fileId === resource.fileId;
  }
  return true;
}
