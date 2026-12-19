import { Card, Icon } from "@clearfile/ui";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentAuthConfig, SIGN_IN_NOT_SET_UP } from "../../lib/auth/config";
import { currentSession } from "../../lib/auth/current";
import { safeNextPath } from "../../lib/auth/next-path";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in", robots: { index: false, follow: false } };
/** Whether sign-in is on is read from the server's environment on every request. */
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  const config = currentAuthConfig();
  if (config.mode === "off") redirect("/");
  const asked = (await searchParams).next;
  const next = safeNextPath(Array.isArray(asked) ? asked[0] : asked);
  if (config.mode === "password" && (await currentSession()) !== null) redirect(next);
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-6 px-4 py-10">
      <div className="flex items-center gap-2.5">
        <span
          aria-hidden="true"
          className="flex size-9 flex-none items-center justify-center rounded-control bg-indigo-600 text-white"
        >
          <Icon name="logo" size={20} />
        </span>
        <span className="text-lg font-medium">Clearfile</span>
      </div>
      <Card padding="lg">
        <h1 className="m-0 mb-1 text-xl font-medium">Sign in</h1>
        {config.mode === "password" ? (
          <>
            <p className="m-0 mb-5 text-[13px] text-muted">
              Use the email and password your office gave you.
            </p>
            <LoginForm next={next} />
          </>
        ) : (
          <p role="alert" className="m-0 text-sm">
            {SIGN_IN_NOT_SET_UP}
          </p>
        )}
      </Card>
    </main>
  );
}
