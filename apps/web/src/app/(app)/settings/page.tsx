import type { Metadata } from "next";
import { StubPage } from "../../../components/stub-page";

export const metadata: Metadata = { title: "Settings" };

export default function Page() {
  return (
    <StubPage
      title="Settings"
      purpose="Team, roles and how the assistant works for Maple Title."
      builtIn="Settings are built in a later work package."
    />
  );
}
