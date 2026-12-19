"use client";

import { Button, Card, EmptyState } from "@clearfile/ui";
import { OFFICE_PHONE } from "../../../lib/status-view";

/** The client's page when the office's records cannot be reached. Nothing here says why. */
export default function StatusError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-xl items-center px-4">
      <Card padding="none" className="w-full">
        <EmptyState
          icon="lock"
          title="We cannot show your closing right now"
          action={
            <Button variant="primary" onClick={reset}>
              Try again
            </Button>
          }
        >
          Nothing has changed. Please try again in a few minutes, or call us at {OFFICE_PHONE}.
        </EmptyState>
      </Card>
    </main>
  );
}
