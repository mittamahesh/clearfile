import { practiceModelForState, type TitleFile } from "@clearfile/core";
import {
  createPostgresSnapshotRepository,
  createWorkspaceSession,
  type QueryFn,
  type SnapshotRepository,
  WorkspaceConflictError,
} from "@clearfile/db";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startFile, uploadDocument } from "./intake";
import { type LivePerson, liveCodec, livePersonId } from "./live";
import { syncQueue } from "./queue-sync";
import { SNAPSHOT_SCHEMA, SUPPORTED_SNAPSHOT_SCHEMAS } from "./snapshot";
import type { WorkflowContext } from "./state";

const PEOPLE: LivePerson[] = [
  { email: "pat@office.example.test", name: "Pat Example", role: "processor" },
  { email: "cleo@office.example.test", name: "Cleo Example", role: "closer" },
];

const pglite = new PGlite();
const query: QueryFn = async (sql, params) => ({
  rows: (await pglite.query(sql, params === undefined ? undefined : [...params])).rows as Record<
    string,
    unknown
  >[],
});

/** A server "boots": it connects to the same database, with nothing remembered in memory. */
async function boot(people: LivePerson[] = PEOPLE, officeName = "Example Title Office") {
  const repository: SnapshotRepository = createPostgresSnapshotRepository(query, {
    supportedSchemas: SUPPORTED_SNAPSHOT_SCHEMAS,
    currentSchema: SNAPSHOT_SCHEMA,
  });
  await repository.ensureSchema();
  return createWorkspaceSession({
    repository,
    tenantId: "office",
    codec: liveCodec({ officeName, people }),
  });
}

/** Opens a file the way the demo seed does: the record, its facts, an audit event. */
function openFile(ctx: WorkflowContext, fileId: string, address: string): void {
  const [actor] = ctx.store.users.list(ctx.tenantId);
  if (actor === undefined) throw new Error("no people");
  const file: TitleFile = {
    id: fileId,
    tenantId: ctx.tenantId,
    address,
    type: "purchase",
    state: "TX",
    statePracticeModel: practiceModelForState("TX"),
    stage: "intake",
    parties: [
      { role: "buyer", name: "A. Buyer" },
      { role: "seller", name: "S. Seller" },
    ],
    closingDate: "2027-02-12",
    stageHistory: [{ from: null, to: "intake", at: ctx.deps.now(), actorId: actor.id }],
  };
  ctx.store.files.put(ctx.tenantId, file);
  ctx.ledger.facts[fileId] = {
    loanNumber: null,
    orderNumber: `ORD-${fileId}`,
    lenderName: null,
    payoffEstimateCents: null,
    loanPrincipalCents: null,
    rateThousandthsPercent: null,
    closingDayOwner: "seller",
    taxYear: 2026,
    feeLines: [],
    cdReceivedOn: null,
    credits: [],
    settlementSignoff: null,
  };
  ctx.audit.record({
    tenantId: ctx.tenantId,
    actorId: actor.id,
    action: "file.opened",
    subject: { type: "file", id: fileId },
    before: null,
    after: `${address}, closing ${file.closingDate}`,
  });
}

beforeAll(async () => {
  await pglite.waitReady;
});
afterAll(async () => {
  await pglite.close();
});

describe("the live workspace on a real Postgres engine", () => {
  it("starts empty, keeps a file across a restart, and the audit chain verifies", async () => {
    const first = await boot();
    const started = await first.open();
    expect(started.workspace.store.files.list("office")).toEqual([]);
    expect(await started.commit()).toBe(false);

    await first.run(async (ctx) => {
      openFile(ctx, "file-1", "1 Example Lane");
      const [pat] = ctx.store.users.list(ctx.tenantId);
      if (pat === undefined) throw new Error("no people");
      const built = startFile(ctx, pat, "file-1");
      expect(built.ok ? "ok" : built.reason).toBe("ok");
      const uploaded = uploadDocument(ctx, pat, "file-1", {
        id: "doc-contract-1",
        kind: "purchase-contract",
        pages: [["Residential Purchase Contract (fictional)", "Buyer: A. Buyer"]],
      });
      expect(uploaded.ok).toBe(true);
      syncQueue(ctx);
    });

    // The server restarts: nothing is remembered, a new session reads the database.
    const second = await boot();
    const { workspace: ctx } = await second.open();
    const t = ctx.tenantId;
    expect(ctx.store.files.list(t).map((f) => [f.id, f.address, f.stage])).toEqual([
      ["file-1", "1 Example Lane", "requirements"],
    ]);
    expect(ctx.store.requirements.list(t).length).toBeGreaterThan(0);
    expect(ctx.store.documents.list(t).map((d) => d.id)).toEqual(["doc-contract-1"]);
    expect(ctx.ledger.facts["file-1"]?.orderNumber).toBe("ORD-file-1");
    expect(ctx.ledger.docMeta["doc-contract-1"]?.emailId).toBeNull();
    expect(ctx.audit.verify(t)).toEqual({ ok: true });
    const actions = ctx.store.audit.list(t).map((e) => e.action);
    expect(actions.slice(0, 3)).toEqual(["file.opened", "checklist.built", "file.stage-changed"]);
    expect(actions).toContain("document.uploaded");
    expect(ctx.store.queueItems.list(t).length).toBeGreaterThan(0);
  });

  it("keeps the audit chain growing and valid across several restarts", async () => {
    const before = (await (await boot()).open()).workspace.store.audit.list("office").length;
    for (const n of [1, 2, 3]) {
      await (await boot()).run((ctx) => openFile(ctx, `file-more-${n}`, `${n} Sample Road`));
    }
    const { workspace: ctx } = await (await boot()).open();
    expect(ctx.store.audit.list("office")).toHaveLength(before + 3);
    expect(ctx.audit.verify("office")).toEqual({ ok: true });
    expect(ctx.store.files.list("office").map((f) => f.id)).toContain("file-more-3");
  });

  it("brings the office name and the people up to date from the sign-in list on every start", async () => {
    const renamed: LivePerson[] = [
      { email: "PAT@office.example.test", name: "Pat Renamed", role: "processor" },
      PEOPLE[1] as LivePerson,
      { email: "new@office.example.test", name: "Nia New", role: "manager" },
    ];
    const { workspace: ctx } = await (await boot(renamed, "Renamed Office")).open();
    expect(ctx.store.tenants.get("office")?.name).toBe("Renamed Office");
    expect(ctx.store.users.get("office", livePersonId("pat@office.example.test"))?.name).toBe(
      "Pat Renamed",
    );
    expect(ctx.store.users.list("office").map((u) => u.name)).toContain("Nia New");
    // Still the same files: the roster change did not touch the work.
    expect(ctx.store.files.list("office").length).toBeGreaterThan(0);
  });

  it("refuses the second of two people saving at once, and the first one's file is safe", async () => {
    const a = await boot();
    const b = await boot();
    const [one, two] = [await a.open(), await b.open()];
    openFile(one.workspace, "file-race-a", "7 Race Street");
    openFile(two.workspace, "file-race-b", "8 Race Street");
    await one.commit();
    await expect(two.commit()).rejects.toBeInstanceOf(WorkspaceConflictError);
    const { workspace: ctx } = await (await boot()).open();
    const ids = ctx.store.files.list("office").map((f) => f.id);
    expect(ids).toContain("file-race-a");
    expect(ids).not.toContain("file-race-b");
    expect(ctx.audit.verify("office")).toEqual({ ok: true });
  });

  it("stores the document as real jsonb that can be queried, with the schema envelope", async () => {
    const { rows } = await pglite.query<{ schema: number; files: number; tenant: string }>(
      `select (data->>'schema')::int as schema,
              jsonb_array_length(data->'files') as files,
              data->'tenant'->>'name' as tenant
         from workspace_snapshots where tenant_id = 'office'`,
    );
    expect(rows[0]?.schema).toBe(SNAPSHOT_SCHEMA);
    expect(rows[0]?.files).toBeGreaterThan(0);
    expect(rows[0]?.tenant).toBe("Example Title Office");
  });
});
