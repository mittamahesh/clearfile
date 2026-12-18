import { createDemoRuntime } from "@clearfile/workflows";
import { describe, expect, it } from "vitest";
import { primeDemo } from "../../lib/demo-prime";
import { addCredit } from "./credit-command";
import { signOff } from "./signoff-command";

const OAK = "file-48-oak";

describe("signOff", () => {
  it("says what is in the way while the settlement is not clear", async () => {
    const rt = createDemoRuntime({ env: {} });
    await primeDemo(rt);
    const refused = signOff(rt, "closer", OAK);
    expect(refused).toMatchObject({ ok: false, tone: "error" });
    expect(refused.message).toContain("cannot be signed off yet");
  });

  it("is refused for a processor, and done once for a closer", async () => {
    const rt = createDemoRuntime({ env: {} });
    await primeDemo(rt);
    addCredit(rt, "closer", OAK);
    expect(signOff(rt, "processor", OAK).message).toBe("A processor cannot sign off a settlement");
    expect(signOff(rt, "closer", OAK)).toEqual({
      ok: true,
      tone: "success",
      message: "Settlement signed off by Cleo Closer. Nothing was sent and no money moved.",
    });
    expect(signOff(rt, "manager", OAK).message).toBe("The settlement is already signed off");
  });
});
