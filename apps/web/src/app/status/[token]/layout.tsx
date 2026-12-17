import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ToastProvider } from "../../../components/toast";

/** Client links are private. Keep them out of search engines and out of referrers. */
export const metadata: Metadata = {
  title: "Your closing",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function StatusLayout({ children }: { children: ReactNode }) {
  return <ToastProvider>{children}</ToastProvider>;
}
