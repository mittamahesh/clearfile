"use client";

import { Icon } from "@clearfile/ui";
import { useEffect, useRef, useState } from "react";
import { simulateInboundAction } from "../../app/actions";
import { ActionForm } from "../action-form";

export type InboundChoice = { id: string; subject: string; from: string; arrived: boolean };

/**
 * Feeds one of the demo emails through the inbox agent. It is the only way mail arrives in this
 * demo, so the menu says which ones already did.
 */
export function SimulateInbound({ choices }: { choices: InboundChoice[] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const waiting = choices.filter((choice) => !choice.arrived).length;

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    function onPointer(event: PointerEvent) {
      if (box.current && !box.current.contains(event.target as Node)) setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointer);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="simulate-menu"
        onClick={() => setOpen((value) => !value)}
        className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-control border border-fill bg-fill px-3.5 text-[13px] font-medium whitespace-nowrap text-on-fill hover:border-fill-hover hover:bg-fill-hover md:min-h-9"
      >
        <Icon name="inbox" size={16} />
        Simulate inbound
        <span className="sr-only">, {waiting} emails waiting to arrive</span>
      </button>
      {open ? (
        <div
          id="simulate-menu"
          className="absolute right-0 z-30 mt-2 w-[min(26rem,calc(100vw-2rem))] rounded-card border border-line bg-surface p-2 shadow-lg"
        >
          <p className="m-0 px-2 pt-1 pb-2 text-xs text-muted">
            Pick an email to arrive now. The assistant sorts it; nothing is sent.
          </p>
          <ActionForm action={simulateInboundAction}>
            <ul className="m-0 flex max-h-[22rem] list-none flex-col overflow-y-auto p-0">
              {choices.map((choice) => (
                <li key={choice.id}>
                  <button
                    type="submit"
                    name="emailId"
                    value={choice.id}
                    disabled={choice.arrived}
                    onClick={() => window.setTimeout(() => setOpen(false), 0)}
                    className="flex min-h-11 w-full flex-col items-start rounded-control px-2 py-1.5 text-left hover:bg-hover disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <span className="text-[13px] font-medium">{choice.subject}</span>
                    <span className="text-xs text-muted">
                      {choice.arrived ? "Already arrived" : `From ${choice.from}`}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </ActionForm>
        </div>
      ) : null}
    </div>
  );
}
