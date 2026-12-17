import type { Metadata } from "next";
import { StubPage } from "../../../components/stub-page";

export const metadata: Metadata = { title: "Reports" };

export default function Page() {
  return (
    <StubPage
      title="Reports"
      purpose="How files move through your office"
      builtIn=" closings, delays and who is waiting on whom."
    />
  );
}
