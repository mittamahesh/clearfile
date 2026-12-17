import { Card, EmptyState } from "@clearfile/ui";
import { LinkButton } from "../../components/link-button";

export default function NotFound() {
  return (
    <Card padding="none" className="mx-auto mt-8 max-w-xl">
      <EmptyState
        icon="search"
        title="We cannot find that file"
        action={<LinkButton href="/files">Back to Files</LinkButton>}
      >
        The link may be old, or the file may have moved.
      </EmptyState>
    </Card>
  );
}
