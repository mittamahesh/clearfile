"use client";

import { Card, CardHeader, Input, Select } from "@clearfile/ui";
import { type ChangeEvent, useActionState, useEffect, useState } from "react";
import { saveContactAction } from "../../app/(app)/files/[id]/contact-actions";
import type { ContactRow, ContactState } from "../../lib/workspace/contact-commands";
import { SubmitButton } from "../action-form";
import { useNotify } from "../toast";

/**
 * Who a file's follow-ups are written to. A person types each contact in; it is recorded with who
 * entered it. A contact only addresses a draft: nothing is sent until a second person approves it.
 */
export function ContactsCard({
  fileId,
  rows,
  choices,
  mayEnter,
}: {
  fileId: string;
  rows: ContactRow[];
  choices: { key: string; label: string }[];
  mayEnter: boolean;
}) {
  const notify = useNotify();
  const [state, action] = useActionState<ContactState, FormData>(async (previous, data) => {
    const next = await saveContactAction(previous, data);
    if (next?.ok) notify(next.message);
    return next;
  }, null);
  const [values, setValues] = useState({ key: "hoa", name: "", email: "" });
  useEffect(() => {
    if (state?.ok) setValues((now) => ({ ...now, name: "", email: "" }));
  }, [state]);
  const bind = (key: "name" | "email") => ({
    name: key,
    value: values[key],
    onChange: (event: ChangeEvent<HTMLInputElement>) =>
      setValues((now) => ({ ...now, [key]: event.target.value })),
  });
  const problem = (key: string) => {
    const text = state?.problems[key];
    return text === undefined ? {} : { error: text };
  };
  return (
    <Card
      as="section"
      id="contacts"
      aria-labelledby="contacts-h"
      padding="none"
      className="scroll-mt-4"
    >
      <CardHeader id="contacts-h" title="Contacts" meta="Where follow-ups are addressed" />
      {rows.length === 0 ? (
        <p className="m-0 border-t border-line px-5 py-4 text-[13px] text-muted">
          No contacts yet. Add the HOA manager, the payoff desk and the others, so a follow-up has
          someone to be written to.
        </p>
      ) : (
        <ul className="m-0 list-none p-0">
          {rows.map((row) => (
            <li
              key={row.key}
              className="flex flex-col gap-0.5 border-t border-line px-5 py-3 text-[13px]"
            >
              <span className="font-medium">{row.label}</span>
              <span className="break-words">
                {row.name} · {row.email}
              </span>
              <span className="text-muted">{row.entry}</span>
            </li>
          ))}
        </ul>
      )}
      {mayEnter ? (
        <form
          action={action}
          noValidate
          aria-label="Add or change a contact"
          className="flex max-w-xl flex-col gap-4 border-t border-line px-5 py-4"
        >
          <input type="hidden" name="fileId" value={fileId} />
          <Select
            label="Who is this?"
            name="key"
            value={values.key}
            onChange={(event) => setValues((now) => ({ ...now, key: event.target.value }))}
            {...problem("key")}
          >
            {choices.map((choice) => (
              <option key={choice.key} value={choice.key}>
                {choice.label}
              </option>
            ))}
          </Select>
          <Input label="Name" {...bind("name")} autoComplete="off" {...problem("name")} />
          <Input
            label="Email address"
            {...bind("email")}
            type="email"
            autoComplete="off"
            {...problem("email")}
          />
          {state && !state.ok ? (
            <p
              role="alert"
              className="m-0 rounded-control border border-danger-line bg-danger-bg px-3 py-2 text-[13px] text-danger-fg"
            >
              {state.message}
            </p>
          ) : null}
          <div>
            <SubmitButton variant="primary">Save the contact</SubmitButton>
          </div>
        </form>
      ) : (
        <p className="m-0 border-t border-line px-5 py-4 text-[13px] text-muted">
          You cannot change this file's contacts.
        </p>
      )}
    </Card>
  );
}
