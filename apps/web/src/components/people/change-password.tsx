"use client";

import { Input } from "@clearfile/ui";
import { changePasswordAction } from "../../app/(app)/settings/people-actions";
import { SubmitButton } from "../action-form";
import { PeopleForm } from "./people-form";

/** Current password, then the new one twice. At least 12 characters. */
export function ChangePassword() {
  return (
    <PeopleForm
      action={changePasswordAction}
      aria-label="Change your password"
      className="max-w-sm"
    >
      <div className="flex flex-col gap-3">
        <Input
          label="Current password"
          name="current"
          type="password"
          autoComplete="current-password"
          required
        />
        <Input
          label="New password"
          name="next"
          type="password"
          autoComplete="new-password"
          minLength={12}
          hint="At least 12 characters."
          required
        />
        <Input
          label="New password again"
          name="again"
          type="password"
          autoComplete="new-password"
          minLength={12}
          required
        />
      </div>
      <div>
        <SubmitButton variant="primary">Change password</SubmitButton>
      </div>
    </PeopleForm>
  );
}
