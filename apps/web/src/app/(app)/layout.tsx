import type { ReactNode } from "react";
import { AppShell } from "../../components/app-shell";
import { TimezoneCookie } from "../../components/clock/timezone-cookie";
import { DatabaseDown } from "../../components/database-down";
import { parseActingRole } from "../../lib/acting-user";
import { getActor } from "../../lib/actor";
import { actAsAvailable } from "../../lib/auth/current";
import { isLiveMode, LiveUnavailableError } from "../../lib/live-mode";
import { getWorkspace } from "../../lib/runtime";
import { getTheme } from "../../lib/theme-server";
import { fileCommands, navBadges } from "../../lib/workspace/nav-model";
import { ROLE_LABEL } from "../../lib/workspace/team";

/** Every screen is rendered on request from the shared workspace, never cached. */
export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: ReactNode }) {
  let rt: Awaited<ReturnType<typeof getWorkspace>>;
  let actor: Awaited<ReturnType<typeof getActor>>;
  let theme: Awaited<ReturnType<typeof getTheme>>;
  try {
    [rt, actor, theme] = [await getWorkspace(), await getActor(), await getTheme()];
  } catch (error) {
    // The saved office cannot be reached: say so in plain words, instead of the framework's page.
    if (error instanceof LiveUnavailableError) return <DatabaseDown message={error.message} />;
    throw error;
  }
  return (
    <AppShell
      tenant={rt.ctx.store.tenants.get(rt.ctx.tenantId)?.name ?? "Clearfile"}
      actor={{ name: actor.name, role: parseActingRole(actor.role), label: ROLE_LABEL[actor.role] }}
      signedIn={!actAsAvailable()}
      theme={theme}
      counts={navBadges(rt.ctx)}
      fileCommands={fileCommands(rt.ctx)}
    >
      {isLiveMode() ? <TimezoneCookie /> : null}
      {children}
    </AppShell>
  );
}
