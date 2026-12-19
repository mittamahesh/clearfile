"use client";

import { buttonClasses, cx, Icon, type IconName } from "@clearfile/ui";
import { useEffect, useRef, useState } from "react";
import { setTheme } from "../app/actions";
import { THEME_LABEL, THEMES, type Theme } from "../lib/theme";

const THEME_ICON: Record<Theme, IconName> = { system: "monitor", light: "sun", dark: "moon" };

/**
 * An icon in the top bar that shows the theme in use. Pressing it opens a short menu: Light, Dark
 * or System. The menu is a form that stays in the page while closed (it is only hidden), so the
 * choice is saved and every screen drawn again with it. Escape or a press elsewhere closes it.
 */
export function ThemeMenu({ theme, className }: { theme: Theme; className?: string }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={root} className={cx("relative", className)}>
      <button
        ref={trigger}
        type="button"
        className={buttonClasses({ size: "icon" })}
        aria-label={`Theme: ${THEME_LABEL[theme]}. Change theme`}
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <Icon name={THEME_ICON[theme]} />
      </button>
      <form
        action={setTheme}
        hidden={!open}
        aria-label="Theme"
        className="absolute top-full right-0 z-40 mt-2 w-44 rounded-card border border-line bg-surface p-1.5"
      >
        {THEMES.map((choice) => (
          <button
            key={choice}
            type="submit"
            name="theme"
            value={choice}
            aria-pressed={choice === theme}
            onClick={() => setOpen(false)}
            className="flex min-h-11 w-full items-center gap-2.5 rounded-control px-2.5 text-left text-[13px] font-medium text-ink hover:bg-hover aria-pressed:bg-indigo-50 aria-pressed:text-indigo-800 md:min-h-9"
          >
            <Icon name={THEME_ICON[choice]} size={16} />
            <span className="flex-1">{THEME_LABEL[choice]}</span>
            {choice === theme ? <Icon name="check" size={16} /> : null}
          </button>
        ))}
      </form>
    </div>
  );
}
