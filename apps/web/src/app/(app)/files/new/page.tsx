import type { Metadata } from "next";
import { IntakeFlow } from "../../../../components/intake/intake-flow";

export const metadata: Metadata = { title: "New file" };

export default function NewFilePage() {
  return <IntakeFlow />;
}
