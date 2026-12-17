import { Card, EmptyState } from "@clearfile/ui";
import { LinkButton } from "../components/link-button";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl items-center px-4">
      <Card padding="none" className="w-full">
        <EmptyState
          icon="search"
          title="We cannot find that page"
          action={<LinkButton href="/">Go to Today</LinkButton>}
        >
          The link may be old, or the file may have moved.
        </EmptyState>
      </Card>
    </main>
  );
}
