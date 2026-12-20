import {
  Card,
  CardHeader,
  Chip,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@clearfile/ui";
import { findSampleFile } from "@clearfile/workflows";
import type { Metadata } from "next";
import { ActAsSwitcher } from "../../../components/act-as";
import { LinkButton } from "../../../components/link-button";
import { PageHeader } from "../../../components/page-header";
import { PeoplePanel } from "../../../components/people/people-panel";
import { ResetDemo } from "../../../components/reset-demo";
import { RemoveSampleFile, TrySampleFile } from "../../../components/sample/sample-file-buttons";
import { SignedInPanel } from "../../../components/sign-out";
import { ThemeSwitcher } from "../../../components/theme-switcher";
import { parseActingRole } from "../../../lib/acting-user";
import { getActor } from "../../../lib/actor";
import { actAsAvailable } from "../../../lib/auth/current";
import { getWorkspace } from "../../../lib/runtime";
import { getTheme } from "../../../lib/theme-server";
import { permissionRows, rulesInForce } from "../../../lib/workspace/settings-model";
import { ROLE_LABEL } from "../../../lib/workspace/team";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const [rt, actor, theme] = [await getWorkspace(), await getActor(), await getTheme()];
  const rules = rulesInForce(rt);
  const sampleId = findSampleFile(rt.ctx);
  const { roles, rows } = permissionRows(rt);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Settings"
        subtitle="The rules in force at this office. They are set in code and shown here so nobody has to guess."
        chips={<Chip tone={rt.mode === "live" ? "review" : "info"}>AI mode: {rt.mode}</Chip>}
      />
      {actAsAvailable() ? (
        <Card as="section" aria-labelledby="acting" padding="lg">
          <h2 id="acting" className="m-0 mb-1 text-base font-medium">
            Acting as {actor.name}
          </h2>
          <p className="m-0 mb-3 text-[13px] text-muted">
            Switch role to see what each one can do. The checks are the real ones: a refusal comes
            from the rule, not from a hidden button.
          </p>
          <ActAsSwitcher role={parseActingRole(actor.role)} className="max-w-sm" />
        </Card>
      ) : (
        <Card as="section" aria-labelledby="acting" padding="lg">
          <h2 id="acting" className="m-0 mb-1 text-base font-medium">
            Signed in as {actor.name}
          </h2>
          <p className="m-0 mb-3 text-[13px] text-muted">
            What you can do depends on your role. The checks are the real ones: a refusal comes from
            the rule, not from a hidden button.
          </p>
          <SignedInPanel
            name={actor.name}
            label={ROLE_LABEL[actor.role]}
            ariaLabel="Your sign-in"
            className="max-w-sm"
          />
        </Card>
      )}
      <PeoplePanel />
      <Card as="section" aria-labelledby="appearance" padding="lg">
        <h2 id="appearance" className="m-0 mb-1 text-base font-medium">
          Appearance
        </h2>
        <p className="m-0 mb-3 text-[13px] text-muted">
          Light, dark, or whatever your device uses. It is saved in this browser only.
        </p>
        <ThemeSwitcher theme={theme} className="max-w-sm" />
      </Card>
      <Card as="section" aria-labelledby="sample" padding="lg">
        <h2 id="sample" className="m-0 mb-1 text-base font-medium">
          Sample file
        </h2>
        <p className="m-0 mb-3 text-[13px] text-muted">
          A made-up resale purchase with its documents, read from recorded answers: no AI is used,
          nothing is counted against your AI limit, and nothing is sent. It shows a payoff above its
          estimate, an HOA balance, a late requirement and a changed wire that the money gate holds.
        </p>
        {sampleId === null ? (
          <TrySampleFile />
        ) : (
          <div className="flex flex-wrap items-start gap-3">
            <LinkButton href={`/files/${sampleId}`}>Open the sample file</LinkButton>
            <RemoveSampleFile fileId={sampleId} />
          </div>
        )}
      </Card>
      {rt.workspace === "live" ? null : (
        <Card as="section" aria-labelledby="demo" padding="lg">
          <h2 id="demo" className="m-0 mb-1 text-base font-medium">
            Demo workspace
          </h2>
          <p className="m-0 mb-3 text-[13px] text-muted">
            Everything here is synthetic and lives in memory. Start over to put every file, email
            and draft back where the morning began.
          </p>
          <ResetDemo />
        </Card>
      )}
      <Card as="section" aria-labelledby="rules" padding="none">
        <CardHeader id="rules" title="Rules in force" />
        <ul className="m-0 list-none p-0">
          {rules.map((rule) => (
            <li key={rule.id} className="border-t border-line px-5 py-3.5">
              <p className="m-0 font-medium">{rule.title}</p>
              <p className="m-0 text-[13px] text-muted">{rule.detail}</p>
            </li>
          ))}
        </ul>
      </Card>
      <Card as="section" aria-labelledby="perms" padding="none">
        <CardHeader id="perms" title="Who can do what" />
        <ul className="m-0 list-none p-0 md:hidden">
          {rows.map((row) => (
            <li key={row.action} className="border-t border-line px-5 py-3">
              <p className="m-0 font-medium">{row.action}</p>
              <p className="m-0 text-[13px] text-muted">
                {roles.filter((role) => row.can[role]).join(", ") || "Nobody"}
              </p>
            </li>
          ))}
        </ul>
        <div className="hidden md:block">
          <Table caption="What each role is allowed to do">
            <TableHead>
              <TableRow className="border-t-0 hover:bg-transparent">
                <TableHeaderCell>Action</TableHeaderCell>
                {roles.map((role) => (
                  <TableHeaderCell key={role}>{role}</TableHeaderCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.action}>
                  <TableCell>{row.action}</TableCell>
                  {roles.map((role) => (
                    <TableCell key={role}>
                      {row.can[role] ? "Yes" : <span className="text-muted">No</span>}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Card>
    </div>
  );
}
