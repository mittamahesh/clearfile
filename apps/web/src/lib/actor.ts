import type { User } from "@clearfile/core";
import { cookies } from "next/headers";
import { getWorkspace } from "./runtime";
import { ACT_AS_COOKIE, parseActAs } from "./workspace/act-as";

/** The person this browser is acting as, from the cookie the sidebar switcher sets. */
export async function getActor(): Promise<User> {
  const jar = await cookies();
  const rt = await getWorkspace();
  return rt.actAs(parseActAs(jar.get(ACT_AS_COOKIE)?.value));
}
