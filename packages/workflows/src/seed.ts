import {
  approveDraft,
  buildChecklist,
  type Context,
  createContext,
  createDraft,
  createMemoryStore,
  type Deps,
  type Document,
  markDraftSent,
  practiceModelForState,
  type Requirement,
  type Role,
  recordApproval,
  requestApproval,
  STAGES,
  type Stage,
  type TitleFile,
  testDeps,
  type User,
} from "@clearfile/core";
import { getFile, getTenant } from "@clearfile/fixtures";
import { syncQueue } from "./queue-sync";
import {
  DEMO_NOW,
  FILE_SEEDS,
  type FileSeed,
  MAPLE_VERIFIED,
  TRUST_SEED,
  USER_IDS,
} from "./seed-data";
import { createLedger, SYSTEM_ACTOR, type WorkflowContext } from "./state";

export interface DemoUsers {
  processor: User;
  closer: User;
  manager: User;
  /** A read-only status link for the 123 Maple St buyer. */
  client: User;
}

export interface DemoWorkspace {
  ctx: WorkflowContext;
  users: DemoUsers;
  /** The user the UI "acts as" for a role. */
  actAs(role: Role): User;
}

const HISTORY_START = Date.parse("2026-12-01T09:00:00.000Z");

/** A clock for the past: the seed writes history (stage moves, a sent request) before "now". */
function historyClock(): { now(): string; jumpTo(iso: string): void } {
  let current = HISTORY_START;
  return {
    now: () => {
      current += 60_000;
      return new Date(current).toISOString();
    },
    jumpTo: (iso) => {
      current = Date.parse(iso);
    },
  };
}

function demoUsers(tenantId: string): DemoUsers {
  return {
    processor: { id: USER_IDS.processor, tenantId, name: "Pat Processor", role: "processor" },
    closer: { id: USER_IDS.closer, tenantId, name: "Cleo Closer", role: "closer" },
    manager: { id: USER_IDS.manager, tenantId, name: "Max Manager", role: "manager" },
    client: {
      id: USER_IDS.client,
      tenantId,
      name: "J. Rivera (client link)",
      role: "client",
      fileId: "file-123-maple",
    },
  };
}

function historyUpTo(stage: Stage, actorId: string, at: () => string): TitleFile["stageHistory"] {
  return STAGES.slice(0, STAGES.indexOf(stage) + 1).map((to, i) => ({
    from: i === 0 ? null : (STAGES[i - 1] ?? null),
    to,
    at: at(),
    actorId,
  }));
}

type SeedKind = "purchase-contract" | "commitment" | "closing-disclosure";

function seedDocument(seed: FileSeed, tenantId: string, kind: SeedKind): Document {
  const slug = seed.fileId.replace("file-", "");
  const buyer = seed.parties.find((p) => p.role === "buyer")?.name ?? "";
  const title = {
    commitment: "Title insurance commitment (fictional)",
    "purchase-contract": "Residential Purchase Contract (fictional)",
    "closing-disclosure": "Closing Disclosure (fictional)",
  }[kind];
  return {
    id: `doc-seed-${kind}-${slug}`,
    tenantId,
    fileId: seed.fileId,
    kind,
    pages: [[title, `Buyer: ${buyer}`]],
  };
}

function seedFile(ctx: WorkflowContext, seed: FileSeed, at: () => string): void {
  const fixture = getFile(seed.fileId);
  const file: TitleFile = {
    id: seed.fileId,
    tenantId: ctx.tenantId,
    address: fixture.propertyAddress,
    type: "purchase",
    state: "TX",
    statePracticeModel: practiceModelForState("TX"),
    stage: seed.stage,
    parties: seed.parties,
    closingDate: fixture.closingDate,
    stageHistory: historyUpTo(seed.stage, USER_IDS.processor, at),
  };
  ctx.store.files.put(ctx.tenantId, file);
  ctx.ledger.facts[file.id] = structuredClone(seed.facts);
  ctx.ledger.contacts[file.id] = structuredClone(seed.contacts);
  ctx.audit.record({
    tenantId: ctx.tenantId,
    actorId: USER_IDS.processor,
    action: "file.opened",
    subject: { type: "file", id: file.id },
    before: null,
    after: `${file.address}, closing ${file.closingDate}`,
  });
  if (seed.stage === "intake") return;
  const kinds: SeedKind[] = [
    ...(seed.haveContractAndCommitment ? (["purchase-contract", "commitment"] as const) : []),
    ...(seed.facts.cdReceivedOn === null ? [] : (["closing-disclosure"] as const)),
  ];
  const held = kinds.map((kind) => seedDocument(seed, ctx.tenantId, kind));
  for (const doc of held) ctx.store.documents.put(ctx.tenantId, doc);
  for (const req of buildChecklist(file)) {
    const doc = held.find((d) => d.kind === req.documentKind);
    const next: Requirement = doc
      ? { ...req, status: "satisfied", satisfiedByDocumentId: doc.id }
      : req;
    ctx.store.requirements.put(ctx.tenantId, next);
  }
}

/** Maple already had verified wire instructions, and its HOA was asked once five days ago. */
function seedMapleHistory(
  ctx: WorkflowContext,
  users: DemoUsers,
  clock: ReturnType<typeof historyClock>,
): void {
  const fileId = "file-123-maple";
  const original: Document = {
    id: "doc-wire-maple-original",
    tenantId: ctx.tenantId,
    fileId,
    kind: "wire-instructions",
    pages: [
      [
        "WIRE INSTRUCTIONS",
        "Beneficiary: Harbor Mortgage Servicing",
        "Bank: First Bank",
        "ABA routing number: 135792461",
        "Account ending: 9082",
      ],
    ],
  };
  ctx.store.documents.put(ctx.tenantId, original);
  ctx.ledger.docMeta[original.id] = { receivedAt: "2026-12-14T15:02:00.000Z", emailId: null };
  const wire = ctx.store.requirements.get(ctx.tenantId, `${fileId}:wire-instructions`);
  if (wire) {
    ctx.store.requirements.put(ctx.tenantId, {
      ...wire,
      status: "satisfied",
      satisfiedByDocumentId: original.id,
    });
  }
  ctx.ledger.instructions[fileId] = {
    verified: { ...MAPLE_VERIFIED },
    requested: null,
    changePending: false,
    changedAt: null,
    callBack: null,
    releaseApprovalId: null,
  };
  clock.jumpTo("2026-12-12T15:00:00.000Z");
  const hoa = `${fileId}:hoa-letter`;
  const draft = createDraft(ctx, users.processor, {
    fileId,
    to: "Maple Court HOA Manager <hoa@maplecourt-hoa.example.com>",
    subject: "Request: HOA payoff and status letter for 123 Maple St",
    body: "Hello,\n\nCould you please send the HOA payoff and status letter for 123 Maple St? Closing is December 22, 2026.\n\nThank you,\nPat Processor, Maple Title",
  });
  if (!draft.ok) return;
  const asked = requestApproval(ctx, users.processor, { type: "draft", id: draft.value.id }, 1);
  if (!asked.ok) return;
  recordApproval(ctx, users.closer, asked.value.id);
  approveDraft(ctx, users.closer, draft.value.id, asked.value.id);
  markDraftSent(ctx, users.closer, draft.value.id);
  ctx.ledger.chases[hoa] = [
    { requirementId: hoa, level: 1, draftId: draft.value.id, createdAt: clock.now() },
  ];
}

/**
 * The Maple Title demo: five files in sensible stages, the people who work them, their checklists
 * and the queue. Deterministic for a given `deps`. Nothing here needs the network.
 */
export function createDemoWorkspace(deps: Deps = testDeps(DEMO_NOW, "id")): DemoWorkspace {
  const tenant = getTenant();
  const store = createMemoryStore();
  store.tenants.put(tenant);
  const users = demoUsers(tenant.id);
  for (const user of Object.values(users)) store.users.put(tenant.id, user);
  const clock = historyClock();
  const past: Deps = { now: clock.now, newId: deps.newId };
  const seeding: WorkflowContext = {
    ...createContext(store, past),
    tenantId: tenant.id,
    ledger: createLedger(),
  };
  seeding.ledger.trust = structuredClone(TRUST_SEED);
  for (const seed of FILE_SEEDS) seedFile(seeding, seed, clock.now);
  seedMapleHistory(seeding, users, clock);
  const base: Context = createContext(store, deps);
  const ctx: WorkflowContext = { ...base, tenantId: tenant.id, ledger: seeding.ledger };
  ctx.audit.record({
    tenantId: tenant.id,
    actorId: SYSTEM_ACTOR,
    action: "workspace.seeded",
    subject: { type: "tenant", id: tenant.id },
    before: null,
    after: `${FILE_SEEDS.length} demo files`,
  });
  syncQueue(ctx);
  return {
    ctx,
    users,
    actAs: (role) => users[role],
  };
}
