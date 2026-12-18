import { Card, Skeleton, SkeletonRows } from "@clearfile/ui";

export default function Loading() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <Card padding="none">
        <SkeletonRows rows={3} label="Loading releases" />
      </Card>
      <Skeleton className="h-64 w-full rounded-card" />
    </div>
  );
}
