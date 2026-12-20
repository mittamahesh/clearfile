import { openDrafts } from "@clearfile/workflows";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { jar, set, revalidate, redirectTo } = vi.hoisted(() => {
  const jar = new Map<string, string>();
  return {
    jar,
    set: vi.fn((name: string, value: string) => void jar.set(name, value)),
    revalidate: vi.fn(),
    redirectTo: vi.fn((path: string) => {
      throw new Error(`redirect:${path}`);
    }),
  };
});

vi.mock("next/headers", () => ({
  cookies: async () => ({
    set,
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: revalidate }));
vi.mock("next/navigation", () => ({ redirect: redirectTo }));

import { ACTOR_COOKIE } from "../lib/acting-user";
import { getWorkspace, resetRuntime } from "../lib/runtime";
import { THEME_COOKIE } from "../lib/theme";
import { makePdf, ScriptedTransport, TAX_BILL_LINES } from "../lib/workspace/test-pdf";
import {
  approveFollowUpAction,
  changeStateAction,
  closeItemAction,
  enterDetailsAction,
  markReviewedAction,
  readDocumentAction,
  readPastedContractAction,
  readSampleAction,
  readUploadedContractAction,
  resetDemoAction,
  resolveFieldAction,
  runChasingAction,
  setActAs,
  setTheme,
  simulateInboundAction,
  startFileAction,
  uploadPdfAction,
  verifyAuditAction,
} from "./actions";

const form = (values: Record<string, string>): FormData => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};

beforeEach(() => {
  jar.clear();
  resetRuntime();
  set.mockClear();
  revalidate.mockClear();
  redirectTo.mockClear();
});

describe("setActAs", () => {
  it("stores the chosen staff role and refreshes every screen", async () => {
    await setActAs(form({ role: "processor" }));
    expect(set).toHaveBeenCalledWith(
      ACTOR_COOKIE,
      "processor",
      expect.objectContaining({ httpOnly: true, path: "/" }),
    );
    expect(revalidate).toHaveBeenCalledWith("/", "layout");
  });

  it("stores the default for a role it does not offer", async () => {
    await setActAs(form({ role: "client" }));
    expect(set).toHaveBeenCalledWith(ACTOR_COOKIE, "closer", expect.anything());
    await setActAs(new FormData());
    expect(set).toHaveBeenLastCalledWith(ACTOR_COOKIE, "closer", expect.anything());
  });
});

describe("setTheme", () => {
  it("saves the chosen theme for a year and draws every screen again", async () => {
    await setTheme(form({ theme: "dark" }));
    expect(set).toHaveBeenCalledWith(
      THEME_COOKIE,
      "dark",
      expect.objectContaining({ path: "/", sameSite: "lax", maxAge: 31_536_000 }),
    );
    expect(revalidate).toHaveBeenCalledWith("/", "layout");
  });

  it("saves System for a theme it does not offer, or none at all", async () => {
    await setTheme(form({ theme: "purple" }));
    expect(set).toHaveBeenLastCalledWith(THEME_COOKIE, "system", expect.anything());
    await setTheme(new FormData());
    expect(set).toHaveBeenLastCalledWith(THEME_COOKIE, "system", expect.anything());
  });

  it("needs no role: a preference only changes colours", async () => {
    jar.delete(ACTOR_COOKIE);
    await expect(setTheme(form({ theme: "light" }))).resolves.toBeUndefined();
  });
});

describe("approval needs two people", () => {
  it("refuses the person who wrote the draft, then lets the closer send it", async () => {
    const rt = await getWorkspace();
    const draftId = openDrafts(rt.ctx)[0]?.id ?? "";
    jar.set(ACTOR_COOKIE, "processor");
    const refused = await approveFollowUpAction(null, form({ draftId }));
    expect(refused?.ok).toBe(false);
    expect(refused?.message).toMatch(/cannot approve your own request/);
    jar.set(ACTOR_COOKIE, "closer");
    const sent = await approveFollowUpAction(null, form({ draftId }));
    expect(sent?.ok).toBe(true);
    expect(rt.outbox.sent).toHaveLength(1);
    expect(revalidate).toHaveBeenCalledTimes(2);
  });
});

describe("commands run as the person acting", () => {
  it("runs chasing for one file or for all, as the processor", async () => {
    jar.set(ACTOR_COOKIE, "processor");
    expect((await runChasingAction(null, form({ fileId: "file-310-birch" })))?.ok).toBe(true);
    expect((await runChasingAction(null, form({})))?.ok).toBe(true);
  });

  it("closes an item only with a note", async () => {
    const id = "queue:inbox:email-unrelated-vendor";
    expect((await closeItemAction(null, form({ itemId: id, note: "" })))?.ok).toBe(false);
    expect((await closeItemAction(null, form({ itemId: id, note: "Not ours" })))?.ok).toBe(true);
  });

  it("marks a flag checked, reads a document and simulates mail", async () => {
    const flag = "queue:flag:doc-payoff-maple:payoff-variance";
    expect((await markReviewedAction(null, form({ itemId: flag, note: "Called" })))?.ok).toBe(true);
    expect(
      (await readDocumentAction(null, form({ documentId: "doc-wire-maple-original" })))?.ok,
    ).toBe(true);
    const sim = await simulateInboundAction(null, form({ emailId: "email-elm-payoff" }));
    expect(sim?.ok).toBe(true);
    expect((await simulateInboundAction(null, form({ emailId: "email-elm-payoff" })))?.ok).toBe(
      false,
    );
  });

  it("verifies the audit chain for a closer and refuses a processor", async () => {
    expect((await verifyAuditAction())?.message).toMatch(/intact/);
    jar.set(ACTOR_COOKIE, "processor");
    expect((await verifyAuditAction())?.ok).toBe(false);
  });
});

describe("typing the details of a deal", () => {
  const deal = {
    address: "27 Willow Court",
    state: "TX",
    buyer: "Priya Natarajan",
    seller: "Tomas Brandvold",
    price: "425000",
    closingDate: "2027-02-12",
  };

  it("opens a new file and goes to it", async () => {
    await expect(enterDetailsAction(null, form(deal))).rejects.toThrow(
      /^redirect:\/files\/new\?file=file-new-/,
    );
    const rt = await getWorkspace();
    expect(
      rt.ctx.store.files.list(rt.ctx.tenantId).some((file) => file.address === "27 Willow Court"),
    ).toBe(true);
    expect(revalidate).toHaveBeenCalled();
  });

  it("answers each wrong box in plain words and opens nothing", async () => {
    const rt = await getWorkspace();
    const before = rt.ctx.store.files.list(rt.ctx.tenantId).length;
    const result = await enterDetailsAction(null, form({ ...deal, address: "", price: "12.5" }));
    expect(result).toMatchObject({
      ok: false,
      problems: { address: "Enter the property address." },
    });
    expect(rt.ctx.store.files.list(rt.ctx.tenantId)).toHaveLength(before);
    expect(redirectTo).not.toHaveBeenCalled();
  });

  it("saves changes to a file already open without leaving the page", async () => {
    await expect(enterDetailsAction(null, form({ ...deal, seller: "" }))).rejects.toThrow();
    const rt = await getWorkspace();
    const file = rt.ctx.store.files
      .list(rt.ctx.tenantId)
      .find((f) => f.address === "27 Willow Court");
    redirectTo.mockClear();
    const saved = await enterDetailsAction(null, form({ ...deal, fileId: file?.id ?? "" }));
    expect(saved).toMatchObject({ ok: true });
    expect(redirectTo).not.toHaveBeenCalled();
    expect(rt.ctx.store.files.get(rt.ctx.tenantId, file?.id ?? "")?.parties).toHaveLength(2);
  });
});

describe("changing the state of a file", () => {
  it("sets the state of a typed file and works its practice model out again", async () => {
    await expect(
      enterDetailsAction(
        null,
        form({
          address: "100 Example Way",
          state: "TX",
          buyer: "Bea Example",
          seller: "Sam Example",
          price: "",
          closingDate: "2027-03-12",
        }),
      ),
    ).rejects.toThrow();
    const rt = await getWorkspace();
    const file = rt.ctx.store.files
      .list(rt.ctx.tenantId)
      .find((f) => f.address === "100 Example Way");
    const result = await changeStateAction(null, form({ fileId: file?.id ?? "", state: "WA" }));
    expect(result).toEqual({ ok: true, message: "The state is WA. The checklist will follow it." });
    expect(rt.ctx.store.files.get(rt.ctx.tenantId, file?.id ?? "")).toMatchObject({
      state: "WA",
      statePracticeModel: "escrow",
    });
    expect(revalidate).toHaveBeenCalled();
  });

  it("answers in plain words when the code is not a state", async () => {
    const result = await changeStateAction(null, form({ fileId: "file-310-birch", state: "ZZ" }));
    expect(result).toEqual({ ok: false, message: "Choose a two-letter state, like WA." });
  });
});

describe("starting a file from intake", () => {
  it("reads the sample contract and goes to the review", async () => {
    await expect(readSampleAction()).rejects.toThrow("redirect:/files/new?file=file-310-birch");
  });

  it("saves a person's choice, then starts the file and opens it", async () => {
    await expect(readSampleAction()).rejects.toThrow();
    const saved = await resolveFieldAction(
      null,
      form({
        documentId: "doc-contract-birch",
        field: "closing_date",
        value: "2027-01-08",
        note: "Matches the signature page",
      }),
    );
    expect(saved?.ok).toBe(true);
    await expect(startFileAction(null, form({ fileId: "file-310-birch" }))).rejects.toThrow(
      "redirect:/files/file-310-birch",
    );
  });

  it("stays on the page with the reason when the file cannot start", async () => {
    const refused = await startFileAction(null, form({ fileId: "file-nope" }));
    expect(refused?.ok).toBe(false);
    expect(redirectTo).not.toHaveBeenCalled();
  });
});

describe("resetDemoAction", () => {
  it("puts the morning back after changes were made", async () => {
    const rt = await getWorkspace();
    await simulateInboundAction(null, form({ emailId: "email-elm-payoff" }));
    expect(rt.ctx.ledger.inbox["email-elm-payoff"]).toBeDefined();
    const result = await resetDemoAction();
    expect(result).toEqual({ ok: true, message: "The demo is back to the start of the morning." });
    const again = await getWorkspace();
    expect(again).not.toBe(rt);
    expect(again.ctx.ledger.inbox["email-elm-payoff"]).toBeUndefined();
    expect(again.ctx.ledger.inbox["email-maple-payoff"]).toBeDefined();
  });
});

describe("reading a contract on New file", () => {
  const WILLOW = {
    property_address: {
      value: "27 Willow Court",
      quote: "Property address: 27 Willow Court",
      page: 1,
    },
  };
  const contractFile = async (name = "willow.pdf") =>
    new File([await makePdf([["Property address: 27 Willow Court", "Buyer: A. Buyer"]])], name, {
      type: "application/pdf",
    });

  it("makes a new file from an uploaded PDF and goes to its review", async () => {
    const rt = await getWorkspace();
    Object.assign(rt, {
      mode: "live",
      transport: new ScriptedTransport(() => WILLOW, { kind: "purchase-contract" }),
    });
    const data = new FormData();
    data.set("file", await contractFile());
    await expect(readUploadedContractAction(data)).rejects.toThrow(
      /^redirect:\/files\/new\?file=file-new-/,
    );
    const made = rt.ctx.store.files
      .list(rt.ctx.tenantId)
      .find((f) => f.address === "27 Willow Court");
    expect(made?.stage).toBe("intake");
    expect(revalidate).toHaveBeenCalledWith("/", "layout");
  });

  it("makes a new file from pasted text", async () => {
    const rt = await getWorkspace();
    Object.assign(rt, {
      mode: "live",
      transport: new ScriptedTransport(() => WILLOW, { kind: "purchase-contract" }),
    });
    const text = "Residential contract\nProperty address: 27 Willow Court\nBuyer: A. Buyer";
    await expect(readPastedContractAction(form({ text }))).rejects.toThrow(
      /^redirect:\/files\/new\?file=/,
    );
  });

  it("answers with a plain message, and no file, when the demo cannot read it", async () => {
    const rt = await getWorkspace();
    const before = rt.ctx.store.files.list(rt.ctx.tenantId).length;
    const data = new FormData();
    data.set("file", await contractFile());
    const result = await readUploadedContractAction(data);
    expect(result).toMatchObject({ ok: false, message: expect.stringContaining("Live AI is off") });
    expect(await readPastedContractAction(form({ text: "short" }))).toEqual({
      ok: false,
      message: "That is too short to be a contract. Paste more of the text.",
    });
    expect(rt.ctx.store.files.list(rt.ctx.tenantId)).toHaveLength(before);
    expect(redirectTo).not.toHaveBeenCalled();
  });

  it("stops a file over the server limit before reading it, with the plain message", async () => {
    const big = new File([new Uint8Array(4 * 1024 * 1024 + 1)], "big.pdf", {
      type: "application/pdf",
    });
    const data = new FormData();
    data.set("file", big);
    expect(await readUploadedContractAction(data)).toEqual({
      ok: false,
      message: "That file is too big for this server. Use a PDF under 4 MB for now.",
    });
    expect(await readUploadedContractAction(new FormData())).toMatchObject({ ok: false });
  });
});

describe("uploadPdfAction", () => {
  const upload = async (file: File | string, kind = "tax-bill") => {
    const data = form({ fileId: "file-123-maple", kind });
    data.set("file", file);
    return (await uploadPdfAction(null, data)) ?? { ok: false, message: "No answer." };
  };
  const pdfFile = async (lines: (string[] | null)[], name = "bill.pdf") =>
    new File([await makePdf(lines)], name, { type: "application/pdf" });

  it("says live AI is off in the recorded demo, and stores nothing", async () => {
    const rt = await getWorkspace();
    const result = await upload(await pdfFile([TAX_BILL_LINES]));
    expect(result).toEqual({
      ok: false,
      message: "Live AI is off, so this demo can only read its sample documents.",
    });
    expect(
      rt.ctx.store.documents.list(rt.ctx.tenantId).some((d) => d.id.startsWith("doc-upload-")),
    ).toBe(false);
    expect(revalidate).toHaveBeenCalledWith("/", "layout");
  });

  it("asks for a file when none was chosen", async () => {
    expect(await upload("not a file")).toEqual({ ok: false, message: "Choose a PDF to upload." });
    expect(
      await uploadPdfAction(null, form({ fileId: "file-123-maple", kind: "tax-bill" })),
    ).toEqual({
      ok: false,
      message: "Choose a PDF to upload.",
    });
  });

  it("reads an uploaded PDF in live mode as the person acting, and the screens refresh", async () => {
    const rt = await getWorkspace();
    const transport = new ScriptedTransport();
    Object.assign(rt, { mode: "live", transport });
    jar.set(ACTOR_COOKIE, "manager");
    const result = await upload(await pdfFile([TAX_BILL_LINES]));
    expect(result).toEqual({
      ok: true,
      message: "Read three times. 3 of 3 values accepted, the rest wait for you.",
    });
    // The type check, then the three reads.
    expect(transport.calls).toBe(4);
    const uploaded = rt.ctx.audit
      .list(rt.ctx.tenantId)
      .find((e) => e.action === "document.uploaded" && e.subject.id.startsWith("doc-upload-"));
    expect(uploaded?.actorId).toBe("user-max");
  });

  it("has a scanned page transcribed, and never accepts a value from it", async () => {
    const rt = await getWorkspace();
    const transport = new ScriptedTransport(undefined, { scan: () => TAX_BILL_LINES });
    Object.assign(rt, { mode: "live", transport });
    const result = await upload(await pdfFile([null]));
    expect(result).toEqual({
      ok: true,
      message:
        "Read three times. 0 of 3 values accepted, the rest wait for you. Values from scanned pages always wait for you.",
    });
    expect(transport.scans).toBe(2);
  });

  it("shows the type check's refusal as an alert on the screen's form", async () => {
    const rt = await getWorkspace();
    const transport = new ScriptedTransport(undefined, { kind: "payoff-letter" });
    Object.assign(rt, { mode: "live", transport });
    const result = await upload(await pdfFile([TAX_BILL_LINES]));
    expect(result).toMatchObject({
      ok: false,
      message: expect.stringContaining("different kind of document than you chose"),
    });
  });
});
