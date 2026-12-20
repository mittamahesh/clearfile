import { Button } from "@clearfile/ui";
import type { BundleOffer as Offer } from "../../lib/workspace/drop-run";

/**
 * A PDF that seems to hold several documents. The sentence above says which; this is the one click
 * that reads them, each with its own reader. Nothing is read or split until a person clicks, and
 * "Read as one document" keeps the PDF whole, as before.
 */
export function BundleOffer({
  offer,
  disabled,
  onRead,
  onWhole,
}: {
  offer: Offer;
  disabled: boolean;
  onRead: () => void;
  onWhole: () => void;
}) {
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      <Button type="button" variant="primary" disabled={disabled} onClick={onRead}>
        Read the {offer.parts.length} documents
      </Button>
      <Button type="button" variant="secondary" disabled={disabled} onClick={onWhole}>
        Read as one document
      </Button>
    </div>
  );
}
