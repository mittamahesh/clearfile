import { Card, Skeleton, SkeletonRows } from "@clearfile/ui";

export default function Loading() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <Skeleton className="h-8 w-40" />
      <Card padding="none">
        <SkeletonRows rows={4} label="Loading reports" />
      </Card>
    </div>
  );
}
