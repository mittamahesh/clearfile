"use client";

import { type RefObject, useEffect } from "react";
import { isQueueKey, moveSelection } from "../../lib/queue-view";

const TYPING = "input, textarea, select, [contenteditable='true'], dialog[open]";

function isTyping(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(TYPING) !== null;
}

/**
 * j and k move focus between the rows' action links. Enter then opens the focused one,
 * because it is a real link. Keys are ignored while typing or when a dialog is open.
 */
export function useQueueKeys(listRef: RefObject<HTMLUListElement | null>) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey || !isQueueKey(event.key)) return;
      if (event.key === "Enter" || isTyping(event.target)) return;
      const list = listRef.current;
      if (!list) return;
      const actions = Array.from(list.querySelectorAll<HTMLElement>("[data-row-action]"));
      if (actions.length === 0) return;
      const current = actions.findIndex((action) =>
        action.closest("li")?.contains(document.activeElement),
      );
      const next = moveSelection(current, event.key, actions.length);
      actions[next]?.focus();
      actions[next]?.closest("li")?.scrollIntoView({ block: "nearest" });
      event.preventDefault();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [listRef]);
}
