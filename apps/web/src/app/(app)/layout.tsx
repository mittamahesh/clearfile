import type { ReactNode } from "react";
import { AppShell } from "../../components/app-shell";
import { parseActingRole } from "../../lib/acting-user";
import { getActor } from "../../lib/actor";
import { actAsAvailable } from "../../lib/auth/current";
import { getWorkspace } from "../../lib/runtime";
import { fileCommands, navBadges } from "../../lib/workspace/nav-model";
import { ROLE_LABEL } from "../../lib/workspace/team";

/** Every screen is rendered on request from the shared workspace, never cached. */
export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const [rt, actor] = [await getWorkspace(), await getActor()];
  return (
    <AppShell
      tenant={rt.ctx.store.tenants.get(rt.ctx.tenantId)?.name ?? "Clearfile"}
      actor={{ name: actor.name, role: parseActingRole(actor.role), label: ROLE_LABEL[actor.role] }}
      signedIn={!actAsAvailable()}
      counts={navBadges(rt.ctx)}
      fileCommands={fileCommands(rt.ctx)}
    >
      {children}
    </AppShell>
  );
}
