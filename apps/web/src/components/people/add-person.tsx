"use client";

import { Input, Select } from "@clearfile/ui";
import { useState } from "react";
import { addPersonAction } from "../../app/(app)/settings/people-actions";
import { ROLE_CHOICES } from "../../lib/people/view";
import { SubmitButton } from "../action-form";
import { PeopleForm } from "./people-form";
import { TemporaryPassword } from "./temporary-password";

type Added = { name: string; password: string };

/**
 * Name, email and role. On success the temporary password is shown once, below the form. The
 * fields are controlled so that a refusal ("already here") keeps what was typed: a form action
 * would otherwise clear them.
 */
export function AddPerson() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("processor");
  const [added, setAdded] = useState<Added | null>(null);
  return (
    <div className="flex flex-col gap-4">
      <PeopleForm
        action={addPersonAction}
        toast={false}
        aria-label="Add a person"
        onDone={(result) => {
          if (result.ok && result.temporaryPassword !== undefined) {
            setAdded({ name: name.trim(), password: result.temporaryPassword });
            setName("");
            setEmail("");
            setRole("processor");
          }
        }}
      >
        <div className="grid gap-3 md:grid-cols-3">
          <Input
            label="Name"
            name="name"
            autoComplete="off"
            required
            maxLength={100}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <Input
            label="Email"
            name="email"
            type="email"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <Select
            label="Role"
            name="role"
            value={role}
            onChange={(event) => setRole(event.target.value)}
          >
            {ROLE_CHOICES.map((choice) => (
              <option key={choice.value} value={choice.value}>
                {choice.label}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <SubmitButton variant="primary">Add person</SubmitButton>
        </div>
      </PeopleForm>
      {added === null ? null : (
        <TemporaryPassword
          name={added.name}
          password={added.password}
          onDone={() => setAdded(null)}
        />
      )}
    </div>
  );
}
