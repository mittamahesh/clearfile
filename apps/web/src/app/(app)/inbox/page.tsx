import type { Metadata } from "next";
import { StubPage } from "../../../components/stub-page";

export const metadata: Metadata = { title: "Inbox" };

export default function Page() {
  return (
    <StubPage
      title="Inbox"
      purpose="Email that was matched to files, and anything the assistant could not place."
      builtIn="The inbox and matching are built in a later work package."
    />
  );
}
