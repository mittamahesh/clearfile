import { Card, Skeleton, SkeletonRows } from "@clearfile/ui";

export default function Loading() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <Card padding="none">
        <SkeletonRows rows={5} label="Loading the inbox" />
      </Card>
    </div>
  );
}
