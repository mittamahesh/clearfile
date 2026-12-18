import { Card, EmptyState } from "@clearfile/ui";
import { OFFICE_PHONE } from "../../../lib/status-view";

export default function StatusNotFound() {
  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-xl items-center px-4">
      <Card padding="none" className="w-full">
        <EmptyState icon="lock" title="This link is not working">
          It may have expired or been copied wrong. Please call us at {OFFICE_PHONE} and we will
          send you a new one.
        </EmptyState>
      </Card>
    </main>
  );
}
