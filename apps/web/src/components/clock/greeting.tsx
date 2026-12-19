"use client";

import { useSyncExternalStore } from "react";
import { greetingForHour } from "../../lib/format";

const noSubscription = () => () => {};
const localGreeting = () => greetingForHour(new Date().getHours());

/**
 * The Today greeting for a live workspace, read from the browser's own clock so it is right on the
 * first paint in the viewer's time zone. `serverGreeting` is what the server could say: the real
 * greeting when it already knows the viewer's zone, or null on a first visit, when it says a plain
 * "Hello" rather than a wrong "Good morning". Once the page loads, the browser's hour takes over.
 */
export function Greeting({
  firstName,
  serverGreeting,
}: {
  firstName: string;
  serverGreeting: string | null;
}) {
  const text = useSyncExternalStore(noSubscription, localGreeting, () => serverGreeting ?? "Hello");
  return <span suppressHydrationWarning>{`${text}, ${firstName}`}</span>;
}
