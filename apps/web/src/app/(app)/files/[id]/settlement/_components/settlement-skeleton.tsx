import { Card, Skeleton, SkeletonRows } from "@clearfile/ui";

/** The shape of the settlement screen while it loads. */
export function SettlementSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {["clock", "fees", "credit", "prorations"].map((key) => (
          <Skeleton key={key} className="h-20 rounded-card" />
        ))}
      </div>
      <Card padding="none">
        <SkeletonRows rows={5} label="Loading the settlement" />
      </Card>
      <div className="grid gap-6 lg:grid-cols-2">
        <Skeleton className="h-56 rounded-card" />
        <Skeleton className="h-56 rounded-card" />
      </div>
    </div>
  );
}
