import type { Metadata } from "next";
import { StubPage } from "../../../components/stub-page";

export const metadata: Metadata = { title: "Money gate" };

export default function Page() {
  return (
    <StubPage
      title="Money gate"
      purpose="Check every payment before money leaves the trust account. Release stays locked until every check passes."
      builtIn="The money gate is built in a later work package."
    />
  );
}
