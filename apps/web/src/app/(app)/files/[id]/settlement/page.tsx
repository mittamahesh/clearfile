import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { StubPage } from "../../../../../components/stub-page";
import { fileById } from "../../../../../lib/demo-data";

export const metadata: Metadata = { title: "Settlement" };

export default async function SettlementPage({ params }: { params: Promise<{ id: string }> }) {
  const file = fileById((await params).id);
  if (!file) notFound();
  return (
    <StubPage
      title={`Settlement, ${file.address}`}
      crumbs={[
        { label: "Files", href: "/files" },
        { label: file.address, href: `/files/${file.id}` },
        { label: "Settlement" },
      ]}
      purpose="Line up the lender's Closing Disclosure against the settlement statement and fix anything over a limit."
      builtIn="The settlement engine and the reconciliation screen are built in a later work package."
    />
  );
}
