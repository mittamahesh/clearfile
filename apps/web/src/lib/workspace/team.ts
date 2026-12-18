import type { Role, TitleFile, User } from "@clearfile/core";
import { SYSTEM_ACTOR, type WorkflowContext } from "@clearfile/workflows";
import type { TeamMember } from "./types";

export const ROLE_LABEL: Record<Role, string> = {
  processor: "Processor",
  closer: "Closer",
  manager: "Manager",
  client: "Client",
};

export function staff(ctx: WorkflowContext): User[] {
  return ctx.store.users.list(ctx.tenantId).filter((user) => user.role !== "client");
}

export function memberOf(user: User): TeamMember {
  return { id: user.id, name: user.name, role: ROLE_LABEL[user.role] };
}

/** A person's name for the activity list. The assistant is shown without a name. */
export function actorName(ctx: WorkflowContext, actorId: string): string {
  if (actorId === SYSTEM_ACTOR) return "assistant";
  return ctx.store.users.get(ctx.tenantId, actorId)?.name ?? "Someone";
}

/** Early stages sit with the processor, from settlement on with the closer. */
export function fileOwner(ctx: WorkflowContext, file: TitleFile): TeamMember {
  const wanted: Role = ["intake", "requirements", "commitment", "chasing"].includes(file.stage)
    ? "processor"
    : "closer";
  const people = staff(ctx);
  const owner = people.find((user) => user.role === wanted) ?? people[0];
  return owner ? memberOf(owner) : { id: "nobody", name: "Unassigned", role: "" };
}

export function closerOf(ctx: WorkflowContext): TeamMember {
  const closer = staff(ctx).find((user) => user.role === "closer") ?? staff(ctx)[0];
  return closer ? memberOf(closer) : { id: "nobody", name: "Your closer", role: "Closer" };
}
