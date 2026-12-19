import { Button } from "@clearfile/ui";
import { logoutAction } from "../app/login/actions";

/**
 * Who is signed in, and the way out. It replaces the Act as switcher when sign-in is on. Pass
 * `showWho={false}` where the screen already shows who is signed in (the desktop sidebar has a
 * user card just above), so the name and role are not written twice.
 */
export function SignedInPanel({
  name,
  label,
  ariaLabel = "Signed in",
  className,
  showWho = true,
}: {
  name: string;
  label: string;
  ariaLabel?: string;
  className?: string;
  showWho?: boolean;
}) {
  return (
    <section aria-label={ariaLabel} className={className}>
      {showWho ? (
        <>
          <p className="m-0 text-xs text-muted">Signed in as</p>
          <p className="m-0 text-sm font-medium break-words">{name}</p>
          <p className="m-0 mb-2 text-xs text-muted">{label}</p>
        </>
      ) : null}
      <form action={logoutAction}>
        <Button type="submit" className="w-full">
          Sign out
        </Button>
      </form>
    </section>
  );
}
