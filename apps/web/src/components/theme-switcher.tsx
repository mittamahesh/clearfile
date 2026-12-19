import { buttonClasses, cx } from "@clearfile/ui";
import { setTheme } from "../app/actions";
import { THEME_LABEL, THEMES, type Theme } from "../lib/theme";

/**
 * Light, Dark or System. It is a plain form, so it works before any script has loaded: the choice
 * is saved in a cookie and the page is drawn again with it.
 */
export function ThemeSwitcher({ theme, className }: { theme: Theme; className?: string }) {
  return (
    <form action={setTheme} className={className}>
      <fieldset className="m-0 min-w-0 border-0 p-0">
        <legend className="mb-1.5 px-0 text-xs text-muted">Theme</legend>
        <div className="grid grid-cols-3 gap-1">
          {THEMES.map((choice) => (
            <button
              key={choice}
              type="submit"
              name="theme"
              value={choice}
              aria-pressed={choice === theme}
              className={cx(buttonClasses({ size: "md" }), "min-w-0 px-1.5 text-xs md:min-h-8")}
            >
              {THEME_LABEL[choice]}
            </button>
          ))}
        </div>
      </fieldset>
    </form>
  );
}
