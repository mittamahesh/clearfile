"use client";

import { Button, Card, ErrorState, Logo } from "@clearfile/ui";
import { useRouter } from "next/navigation";

/**
 * What a person sees when the saved office cannot be reached. It is drawn on its own, with no
 * screen of the office around it, because those need the very data that is missing. `message` is
 * one of the app's own fixed sentences (never a driver's words, an address or a stack).
 */
export function DatabaseDown({ message }: { message: string }) {
  const router = useRouter();
  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-6 px-4">
      <div className="flex items-center gap-2.5">
        <Logo size={32} className="flex-none" />
        <span className="text-lg font-medium">Clearfile</span>
      </div>
      <Card padding="none">
        <ErrorState
          title="We cannot open your office right now"
          action={
            <Button variant="primary" onClick={() => router.refresh()}>
              Try again
            </Button>
          }
        >
          {message}
        </ErrorState>
      </Card>
      <h1 className="sr-only">Clearfile cannot reach its saved files</h1>
    </main>
  );
}
