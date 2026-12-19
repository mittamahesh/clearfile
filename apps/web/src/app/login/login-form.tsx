"use client";

import { Button, Input } from "@clearfile/ui";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { type LoginState, loginAction } from "./actions";

function SignInButton() {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      variant="primary"
      size="lg"
      disabled={pending}
      aria-busy={pending ? true : undefined}
      className="w-full"
    >
      {pending ? "Signing in..." : "Sign in"}
    </Button>
  );
}

/** Two labelled fields and one button. Every failure shows the same sentence in an alert. */
export function LoginForm({ next }: { next: string }) {
  const [state, formAction] = useActionState<LoginState, FormData>(loginAction, null);
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      <Input
        label="Email"
        name="email"
        type="email"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        required
        defaultValue={state?.email ?? ""}
      />
      <Input
        label="Password"
        name="password"
        type="password"
        autoComplete="current-password"
        required
      />
      {state === null ? null : (
        <p
          role="alert"
          className="m-0 rounded-control border border-danger-line bg-danger-bg px-3 py-2 text-[13px] text-danger-fg"
        >
          {state.message}
        </p>
      )}
      <SignInButton />
    </form>
  );
}
