"use client";

import { Button, type ButtonProps } from "@clearfile/ui";
import { useNotify } from "./toast";

export type DemoButtonProps = Omit<ButtonProps, "onClick"> & {
  /** What the real button will do once it is wired up. Shown as a quiet note. */
  note: string;
};

/**
 * A button for something not wired up yet. It answers honestly instead of doing nothing,
 * so wave-2 builders can find every stub by searching for DemoButton.
 */
export function DemoButton({ note, ...rest }: DemoButtonProps) {
  const notify = useNotify();
  return <Button {...rest} onClick={() => notify(note)} />;
}
