"use client";

import { useId, useState } from "react";
import { passwordToggle } from "./password-toggle";

/**
 * The password field with a Show / Hide button inside its right edge. The button names the action
 * ("Show password" / "Hide password"), so it does not also need aria-pressed. Focus stays on the
 * button after a press. The field keeps `current-password` so password managers still fill it.
 */
export function PasswordField() {
  const id = useId();
  const [shown, setShown] = useState(false);
  const toggle = passwordToggle(shown);
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-xs font-medium text-muted">
        Password
      </label>
      <div className="relative">
        <input
          id={id}
          name="password"
          type={toggle.type}
          autoComplete="current-password"
          autoCapitalize="none"
          spellCheck={false}
          required
          className="h-11 w-full rounded-control border border-line-control bg-surface pr-16 pl-3 text-sm text-ink md:h-10"
        />
        <button
          type="button"
          aria-label={toggle.label}
          aria-controls={id}
          onClick={() => setShown((was) => !was)}
          className="absolute inset-y-0 right-0 min-w-14 cursor-pointer rounded-control px-3 text-xs font-medium text-accent"
        >
          {toggle.text}
        </button>
      </div>
    </div>
  );
}
