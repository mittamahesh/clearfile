import { Card, CardHeader, Chip } from "@clearfile/ui";
import { currentAuthConfig } from "../../lib/auth/config";
import { requireSession } from "../../lib/auth/current";
import { formatShortDate } from "../../lib/format";
import { isLiveMode } from "../../lib/live-mode";
import { recentPeopleChanges } from "../../lib/people/ledger";
import { livePeopleDeps } from "../../lib/people/live";
import { listPeople, type PersonRow } from "../../lib/people/service";
import { canChange, SOURCE_LABEL, whyFixed } from "../../lib/people/view";
import { getWorkspace } from "../../lib/runtime";
import { AddPerson } from "./add-person";
import { ChangePassword } from "./change-password";
import { PersonActions } from "./person-actions";

function PersonItem({ person, manager }: { person: PersonRow; manager: boolean }) {
  const reason = whyFixed(person);
  return (
    <li className="border-t border-line px-5 py-3.5" data-testid="person">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <p className="m-0 font-medium break-words">{person.name}</p>
        <Chip tone="info">{person.roleLabel}</Chip>
        <Chip tone="waiting">{SOURCE_LABEL[person.source]}</Chip>
        {person.you ? <Chip tone="clear">You</Chip> : null}
      </div>
      <p className="m-0 text-[13px] break-all text-muted">{person.email}</p>
      {manager && canChange(person) ? <PersonActions person={person} /> : null}
      {manager && reason !== null ? <p className="m-0 mt-1 text-xs text-muted">{reason}</p> : null}
    </li>
  );
}

/**
 * Everyone's own password, and for a manager the people who can sign in. Only in a live workspace
 * (the demo has no people to manage). Nothing here decides who may do what: every action checks
 * the role again on the server (lib/people/service.ts).
 */
export async function PeoplePanel() {
  const config = currentAuthConfig();
  if (!isLiveMode() || config.mode !== "password") return null;
  const me = await requireSession();
  if (me === null) return null;
  const deps = await livePeopleDeps(config);
  const manager = me.role === "manager";
  const people = manager ? await listPeople(deps, me) : [];
  const changes = manager ? await recentPeopleChanges(await getWorkspace()) : [];
  const fromAdmin = config.users.some((user) => user.email === me.email);
  return (
    <>
      <Card as="section" aria-labelledby="password" padding="lg">
        <h2 id="password" className="m-0 mb-1 text-base font-medium">
          Your password
        </h2>
        {fromAdmin ? (
          <p className="m-0 text-[13px] text-muted">
            Your password is set by your administrator. Ask them if you need it changed.
          </p>
        ) : (
          <>
            <p className="m-0 mb-3 text-[13px] text-muted">
              Choose a new password. Everywhere else you are signed in will be signed out.
            </p>
            <ChangePassword />
          </>
        )}
      </Card>
      {manager ? (
        <>
          <Card as="section" aria-labelledby="people" padding="none">
            <CardHeader id="people" title="People" meta={`${people.length} can sign in`} />
            <p className="m-0 px-5 pb-3 text-[13px] text-muted">
              Everyone who can sign in to this office. People set up by your administrator can only
              be changed in the server settings. People you add here can be changed or removed, and
              a removed person is signed out right away.
            </p>
            <ul className="m-0 list-none p-0" aria-label="People who can sign in">
              {people.map((person) => (
                <PersonItem key={person.email} person={person} manager />
              ))}
            </ul>
          </Card>
          <Card as="section" aria-labelledby="add-person" padding="lg">
            <h2 id="add-person" className="m-0 mb-1 text-base font-medium">
              Add a person
            </h2>
            <p className="m-0 mb-3 text-[13px] text-muted">
              We make a temporary password and show it to you once. Give it to them and ask them to
              change it under Settings.
            </p>
            <AddPerson />
          </Card>
          <Card as="section" aria-labelledby="people-changes" padding="none">
            <CardHeader id="people-changes" title="Recent changes to people" />
            {changes.length === 0 ? (
              <p className="m-0 border-t border-line px-5 py-3.5 text-[13px] text-muted">
                Nothing yet. Every add, removal and role change is written here and to the audit
                trail.
              </p>
            ) : (
              <ul className="m-0 list-none p-0">
                {changes.map((change) => (
                  <li key={change.id} className="border-t border-line px-5 py-3 text-[13px]">
                    <span className="text-muted">{formatShortDate(change.at)}. </span>
                    {change.text}.
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      ) : null}
    </>
  );
}
