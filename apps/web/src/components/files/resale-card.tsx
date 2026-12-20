import { Card, CardHeader, Chip } from "@clearfile/ui";
import { LinkButton } from "../link-button";

/**
 * The file page's door to the resale package: whether one was read, and a link to its screen. The
 * reading itself, its flags and the upload are on that screen.
 */
export function ResaleCard({
  fileId,
  read,
  flags,
}: {
  fileId: string;
  read: boolean;
  /** How many things the checks flagged, or null when no package is read. */
  flags: number | null;
}) {
  return (
    <Card as="section" aria-labelledby="resale-door" padding="none">
      <CardHeader
        id="resale-door"
        title="Resale package"
        meta={read ? "Read" : "Not read yet"}
        actions={
          read && flags !== null ? (
            <Chip tone={flags === 0 ? "clear" : "review"}>
              {flags === 0 ? "Nothing flagged" : `${flags} to check`}
            </Chip>
          ) : undefined
        }
      />
      <div className="flex flex-col gap-3 border-t border-line px-5 py-4">
        <p className="m-0 text-[13px] text-muted">
          {read
            ? "The certificate, the insurance table, the checklist and the flags, each with its quote and page."
            : "Read an HOA resale package: the certificate, the insurance and what is not in the package."}
        </p>
        <div>
          <LinkButton href={`/files/${fileId}/resale`}>
            {read ? "Open the resale package" : "Read a resale package"}
          </LinkButton>
        </div>
      </div>
    </Card>
  );
}
