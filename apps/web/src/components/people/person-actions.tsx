"use client";

import { Button, Select } from "@clearfile/ui";
import { useState } from "react";
import { changeRoleAction, removePersonAction } from "../../app/(app)/settings/people-actions";
import type { PersonRow } from "../../lib/people/service";
import { ROLE_CHOICES } from "../../lib/people/view";
import { SubmitButton } from "../action-form";
import { PeopleForm } from "./people-form";

/** Change one person's role. The button is only needed once the choice differs from today's. */
function ChangeRole({ person }: { person: PersonRow }) {
  const [role, setRole] = useState<string>(person.role);
  return (
    <PeopleForm
      action={changeRoleAction}
      fields={{ email: person.email }}
      aria-label={`Change role for ${person.name}`}
      className="flex-row flex-wrap items-end"
    >
      <Select
        label="Role"
        name="role"
        value={role}
        onChange={(event) => setRole(event.target.value)}
        className="w-40"
      >
        {ROLE_CHOICES.map((choice) => (
          <option key={choice.value} value={choice.value}>
            {choice.label}
          </option>
        ))}
      </Select>
      <SubmitButton disabled={role === person.role} aria-label={`Save role for ${person.name}`}>
        Save role
      </SubmitButton>
    </PeopleForm>
  );
}

/** Removing is two steps, because the person is signed out the moment it happens. */
function RemovePerson({ person }: { person: PersonRow }) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <Button type="button" variant="danger" onClick={() => setAsking(true)}>
        {`Remove ${person.name}`}
      </Button>
    );
  }
  return (
    <PeopleForm
      action={removePersonAction}
      fields={{ email: person.email }}
      aria-label={`Remove ${person.name}`}
    >
      <p className="m-0 text-[13px]">
        Remove {person.name}? They are signed out right away and cannot sign in again until you add
        them back.
      </p>
      <div className="flex flex-wrap gap-2">
        <SubmitButton variant="danger">Yes, remove</SubmitButton>
        <Button type="button" variant="ghost" onClick={() => setAsking(false)}>
          Keep
        </Button>
      </div>
    </PeopleForm>
  );
}

/** What a manager can do to one person added in the app. */
export function PersonActions({ person }: { person: PersonRow }) {
  return (
    <div className="mt-3 flex flex-col gap-3">
      <ChangeRole person={person} />
      <div>
        <RemovePerson person={person} />
      </div>
    </div>
  );
}
