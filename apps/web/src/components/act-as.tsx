import { buttonClasses, cx } from "@clearfile/ui";
import { setActAs } from "../app/actions";
import { STAFF_CHOICES, type StaffRole } from "../lib/workspace/act-as";

/**
 * "Act as" lets a judge or a new hire see what each role can and cannot do. It sets a cookie;
 * the real permission checks in the workflows then decide, so a refusal is the system's own.
 */
export function ActAsSwitcher({ role, className }: { role: StaffRole; className?: string }) {
  return (
    <form action={setActAs} className={className}>
      <fieldset className="m-0 min-w-0 border-0 p-0">
        <legend className="mb-1.5 px-0 text-xs text-muted">Act as</legend>
        <div className="grid grid-cols-3 gap-1">
          {STAFF_CHOICES.map((choice) => (
            <button
              key={choice.role}
              type="submit"
              name="role"
              value={choice.role}
              aria-pressed={choice.role === role}
              title={choice.blurb}
              className={cx(buttonClasses({ size: "md" }), "min-w-0 px-1.5 text-xs md:min-h-8")}
            >
              {choice.label}
            </button>
          ))}
        </div>
      </fieldset>
    </form>
  );
}
