"use client";

import { Button, Card, ErrorState } from "@clearfile/ui";

export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return (
    <Card padding="none" className="mx-auto mt-8 max-w-xl">
      <ErrorState
        title="Something went wrong on our side"
        action={
          <Button variant="primary" onClick={reset}>
            Try again
          </Button>
        }
      >
        Your work is saved. Try again, and if it keeps happening, tell your admin.
      </ErrorState>
    </Card>
  );
}
