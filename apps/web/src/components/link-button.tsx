import { type ButtonSize, type ButtonVariant, buttonClasses } from "@clearfile/ui";
import Link from "next/link";
import type { ComponentProps } from "react";

type LinkButtonProps = Omit<ComponentProps<typeof Link>, "className"> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
};

/** A link that looks like a button. Use for navigation; use Button for actions. */
export function LinkButton({ variant, size, className, ...rest }: LinkButtonProps) {
  return <Link className={buttonClasses({ variant, size, className })} {...rest} />;
}
