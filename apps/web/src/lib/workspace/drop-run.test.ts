import { describe, expect, it, vi } from "vitest";
import {
  DROP_TOO_BIG_MESSAGE,
  MAX_DROP_FILES,
  NOTHING_KEPT_MESSAGE,
  TOO_MANY_FILES_MESSAGE,
  WAITING_FOR_FILE_MESSAGE,
} from "./drop-plan";
import { type DropEntry, type DropResult, entryOf, runDrop } from "./drop-run";

const pdf = (name: string, size = 1000): DropEntry<string> => entryOf(0, { name, size }, name);
const done = (status: DropResult["status"], extra: Partial<DropResult> = {}): DropResult => ({
  status,
  message: status,
  ...extra,
});

describe("runDrop", () => {
  it("sends the files one at a time, each with the file made so far, and reports every change", async () => {
    const calls: [string, string | null][] = [];
    const changes = vi.fn();
    const run = await runDrop(
      [pdf("payoff.pdf"), pdf("purchase-contract.pdf"), pdf("hoa.pdf")],
      null,
      async (name, fileId) => {
        calls.push([name, fileId]);
        return name.includes("contract")
          ? done("read", { fileId: "file-new-1", created: true })
          : fileId === null
            ? done("deferred")
            : done("read", { fileId });
      },
      changes,
    );
    // The contract goes first, so the others find a file to land on.
    expect(calls).toEqual([
      ["purchase-contract.pdf", null],
      ["payoff.pdf", "file-new-1"],
      ["hoa.pdf", "file-new-1"],
    ]);
    expect(run.fileId).toBe("file-new-1");
    expect(run.made).toBe(true);
    expect(run.entries.map((e) => e.state)).toEqual(["read", "read", "read"]);
    expect(changes).toHaveBeenCalled();
  });

  it("sends a document that came before any file again once a contract has made one", async () => {
    const calls: [string, string | null][] = [];
    const run = await runDrop(
      [pdf("scan-1.pdf"), pdf("scan-2.pdf")],
      null,
      async (name, fileId) => {
        calls.push([name, fileId]);
        if (fileId !== null) return done("read", { fileId });
        return name === "scan-2.pdf"
          ? done("read", { fileId: "file-new-2", created: true })
          : done("deferred");
      },
      () => {},
    );
    expect(calls).toEqual([
      ["scan-1.pdf", null],
      ["scan-2.pdf", null],
      ["scan-1.pdf", "file-new-2"],
    ]);
    expect(run.entries.map((e) => e.state)).toEqual(["read", "read"]);
  });

  it("leaves what is still waiting with the plain reason when no contract made a file", async () => {
    const run = await runDrop(
      [pdf("a.pdf"), pdf("b.pdf")],
      null,
      async () => done("deferred"),
      () => {},
    );
    expect(run.fileId).toBeNull();
    expect(run.made).toBe(false);
    expect(run.entries.map((e) => [e.state, e.message])).toEqual([
      ["deferred", WAITING_FOR_FILE_MESSAGE],
      ["deferred", WAITING_FOR_FILE_MESSAGE],
    ]);
  });

  it("sends the waiting ones once a person has given an address", async () => {
    const waiting = [{ ...pdf("a.pdf"), state: "deferred" as const }];
    const run = await runDrop(
      waiting,
      "file-new-3",
      async (_, id) => done("read", { fileId: id ?? "" }),
      () => {},
    );
    expect(run.entries[0]?.state).toBe("read");
    expect(run.made).toBe(false);
  });

  it("works on a file that is already open, and counts a made file only when this run made it", async () => {
    const run = await runDrop(
      [pdf("a.pdf")],
      "file-1",
      async () => done("needs-person", { fileId: "file-1" }),
      () => {},
    );
    expect(run.entries[0]?.state).toBe("needs-person");
    expect(run.fileId).toBe("file-1");
    expect(run.made).toBe(false);
  });

  it("turns away what cannot be sent without calling the server, and still sends the rest", async () => {
    const send = vi.fn(async () => done("read", { fileId: "file-1" }));
    const run = await runDrop(
      [pdf("big.pdf", 9_000_000), pdf("notes.txt"), pdf("ok.pdf")],
      "file-1",
      send,
      () => {},
    );
    expect(send).toHaveBeenCalledTimes(1);
    expect(run.entries.map((e) => e.state)).toEqual(["refused", "refused", "read"]);
    expect(run.entries[0]?.message).toBe(DROP_TOO_BIG_MESSAGE);
  });

  it("stops at the most files one drop takes and says so for the rest", async () => {
    const files = Array.from({ length: MAX_DROP_FILES + 2 }, (_, i) => pdf(`doc-${i}.pdf`));
    const send = vi.fn(async () => done("read", { fileId: "file-1" }));
    const run = await runDrop(files, "file-1", send, () => {});
    expect(send).toHaveBeenCalledTimes(MAX_DROP_FILES);
    expect(run.entries.slice(-2).map((e) => e.message)).toEqual([
      TOO_MANY_FILES_MESSAGE,
      TOO_MANY_FILES_MESSAGE,
    ]);
  });

  it("says nothing was kept when a request fails, and goes on with the next file", async () => {
    let n = 0;
    const run = await runDrop(
      [pdf("a.pdf"), pdf("b.pdf")],
      "file-1",
      async () => {
        n += 1;
        if (n === 1) throw new Error("the connection dropped");
        return done("read", { fileId: "file-1" });
      },
      () => {},
    );
    expect(run.entries.map((e) => [e.state, e.message])).toEqual([
      ["refused", NOTHING_KEPT_MESSAGE],
      ["read", "read"],
    ]);
    expect(JSON.stringify(run)).not.toContain("connection dropped");
  });
});

describe("runDrop with a PDF that holds several documents", () => {
  const offer = {
    pageCount: 3,
    parts: [
      { label: "letter", pages: [1, 2] },
      { label: "form", pages: [3] },
    ],
  };

  it("stops at an offer: nothing is sent again, the page is not left, and the offer is kept", async () => {
    const send = vi.fn(async () =>
      done("offer", { message: "This PDF looks like 2 documents", offer }),
    );
    const run = await runDrop([pdf("bundle.pdf")], "file-1", send, () => {});
    expect(send).toHaveBeenCalledTimes(1);
    expect(run.entries[0]).toMatchObject({ state: "offer", offer });
  });

  it("keeps one line for each document of a read bundle", async () => {
    const run = await runDrop(
      [pdf("bundle.pdf")],
      "file-1",
      async () => done("read", { details: ["a (p 1): Read", "b (p 2): Read"] }),
      () => {},
    );
    expect(run.entries[0]?.details).toEqual(["a (p 1): Read", "b (p 2): Read"]);
    expect(run.entries[0]?.offer).toBeUndefined();
  });

  it("sends again only the parts that still wait, once one of the parts made the file", async () => {
    const seen: string[] = [];
    const run = await runDrop(
      [pdf("bundle.pdf")],
      null,
      async (payload, fileId) => {
        seen.push(`${payload}|${fileId}`);
        return payload.includes("#")
          ? done("read", { fileId: fileId ?? "", details: ["b (p 2): Read"] })
          : done("deferred", {
              fileId: "file-new-1",
              created: true,
              details: ["a (p 1): Read", "b (p 2): waiting"],
              remaining: [[2]],
            });
      },
      () => {},
      (payload, groups) => `${payload}#${JSON.stringify(groups)}`,
    );
    expect(seen).toEqual(["bundle.pdf|null", "bundle.pdf#[[2]]|file-new-1"]);
    expect(run).toMatchObject({ fileId: "file-new-1", made: true });
    expect(run.entries[0]?.state).toBe("read");
  });

  it("leaves a bundle that still waits for a file with what was said about its parts", async () => {
    const run = await runDrop(
      [pdf("bundle.pdf")],
      null,
      async () => done("deferred", { details: ["x (p 1): waiting"], remaining: [[1]] }),
      () => {},
    );
    expect(run.entries[0]).toMatchObject({
      state: "deferred",
      message: WAITING_FOR_FILE_MESSAGE,
      details: ["x (p 1): waiting"],
    });
  });
});
