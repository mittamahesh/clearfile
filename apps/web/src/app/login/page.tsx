import { Logo } from "@clearfile/ui";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentAuthConfig, SIGN_IN_NOT_SET_UP } from "../../lib/auth/config";
import { currentSession } from "../../lib/auth/current";
import { safeNextPath } from "../../lib/auth/next-path";
import { BrandBackdrop, BrandIllustration } from "./art/brand-art";
import { FormBottomArcs, FormTopArcs, PaperPlane } from "./art/form-art";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in", robots: { index: false, follow: false } };
/** Whether sign-in is on is read from the server's environment on every request. */
export const dynamic = "force-dynamic";

const PROMISES = [
  "Every value comes with its quote and page.",
  "A person approves every wire.",
  "Unknown is never shown as zero.",
] as const;

/**
 * The brand side. From the md breakpoint it is a full-height column on the left with the three
 * promises; on a phone it is a compact strip with the name and the headline only. The artwork
 * behind the words is decoration (see ./art): it sits under the text and takes no clicks.
 */
function BrandPanel() {
  return (
    <div className="login-brand relative flex flex-none flex-col justify-center gap-2 overflow-hidden bg-panel px-5 py-4 text-on-panel md:min-h-dvh md:w-[42%] md:gap-10 md:px-[42px] md:py-14">
      <BrandBackdrop />
      <BrandIllustration />
      <div className="relative flex items-center gap-2.5">
        <Logo size={36} className="flex-none rounded-[25%] ring-1 ring-on-panel/15" />
        <span className="text-lg font-medium">Clearfile</span>
      </div>
      <p className="relative m-0 text-base font-medium md:text-[28px] md:leading-tight">
        Every file, cleared.
      </p>
      <ul className="relative m-0 hidden list-none flex-col gap-4 p-0 text-[15px] md:flex">
        {PROMISES.map((promise) => (
          <li key={promise} className="flex items-start gap-3">
            <span aria-hidden="true" className="mt-[7px] size-2 flex-none rounded-full bg-accent" />
            {promise}
          </li>
        ))}
      </ul>
    </div>
  );
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  const config = currentAuthConfig();
  if (config.mode === "off") redirect("/");
  const asked = (await searchParams).next;
  const next = safeNextPath(Array.isArray(asked) ? asked[0] : asked);
  if (config.mode === "password" && (await currentSession()) !== null) redirect(next);
  return (
    <main className="flex min-h-dvh flex-col md:flex-row">
      <BrandPanel />
      <div className="relative flex flex-1 items-start justify-center overflow-hidden bg-surface px-5 py-8 md:items-center md:px-12 md:py-10">
        <FormTopArcs />
        <FormBottomArcs />
        <div className="relative w-full max-w-sm">
          <PaperPlane />
          <h1 className="m-0 mb-1.5 text-2xl font-medium">Sign in</h1>
          {config.mode === "password" ? (
            <>
              <p className="m-0 mb-6 text-[13px] text-muted">
                Use the email and password your office gave you.
              </p>
              <LoginForm next={next} />
            </>
          ) : (
            <p role="alert" className="m-0 text-sm">
              {SIGN_IN_NOT_SET_UP}
            </p>
          )}
        </div>
      </div>
    </main>
  );
}
