"use client";

import { Button, type ButtonProps } from "@clearfile/ui";
import { useFormStatus } from "react-dom";

/** A submit button that waits while its form is working, so a double click cannot send twice. */
export function SubmitButton({ children, disabled, ...rest }: ButtonProps) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={disabled || pending} aria-busy={pending || undefined} {...rest}>
      {children}
    </Button>
  );
}
