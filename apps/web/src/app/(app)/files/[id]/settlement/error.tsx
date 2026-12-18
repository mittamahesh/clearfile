"use client";

import { Button, Card, ErrorState } from "@clearfile/ui";

export default function SettlementError({ reset }: { error: Error; reset: () => void }) {
  return (
    <Card padding="none" className="mx-auto mt-8 max-w-xl">
      <ErrorState
        title="The settlement could not load"
        action={
          <Button variant="primary" onClick={reset}>
            Try again
          </Button>
        }
      >
        Nothing was changed. Try again, and if it keeps happening, tell your admin.
      </ErrorState>
    </Card>
  );
}
