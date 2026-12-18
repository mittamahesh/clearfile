import { Button } from "@clearfile/ui";
import { resetDemoAction } from "../actions";

/** This workspace is a demo that lives in memory. One button puts it back the way it started. */
export function ResetDemo() {
  return (
    <form
      action={resetDemoAction}
      className="flex flex-wrap items-center gap-3 text-[13px] text-muted"
    >
      <p className="m-0 flex-1 basis-64">
        This is a demo workspace. Nothing here is sent to a bank, and starting over only restores
        the sample files.
      </p>
      <Button type="submit" variant="ghost">
        Start the demo over
      </Button>
    </form>
  );
}
