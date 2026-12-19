import {
  type FunctionComponent,
  createElement as h,
  type ReactElement,
  type ReactNode,
} from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Avatar } from "./avatar";
import { Button } from "./button";
import { Callout } from "./callout";
import { Card, CardHeader } from "./card";
import { Chip, StatusChip } from "./chip";
import { Input, Select, Textarea } from "./fields";
import { Logo } from "./logo";
import { MobileTabBar } from "./mobile-tab-bar";
import { ProgressStepper } from "./progress-stepper";
import { Sidebar } from "./sidebar";
import { SkeletonRows } from "./skeleton";
import { Stat, StatGroup } from "./stat";
import { EmptyState, ErrorState } from "./states";
import { StepList } from "./step-list";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from "./table";
import { Tabs } from "./tabs";

function CustomLink({ href, children }: { href: string; children?: ReactNode }) {
  return h("a", { href, "data-custom": "yes" }, children);
}

/** createElement, for components whose props require children. */
function withChildren<P extends { children: ReactNode }>(
  component: (props: P) => ReactElement | null,
  props: Omit<P, "children">,
  children: ReactNode,
): ReactElement {
  return h(component as FunctionComponent<Record<string, unknown>>, props, children);
}

const html = (element: ReactElement) => renderToStaticMarkup(element);
const count = (haystack: string, needle: string) => haystack.split(needle).length - 1;

const items = [
  {
    id: "today",
    label: "Today",
    href: "/",
    icon: "today" as const,
    badge: { count: 5, tone: "info" as const, label: "need you" },
  },
  { id: "files", label: "Files", href: "/files", icon: "files" as const },
];

describe("Button", () => {
  it("is a real button that does not submit forms by default", () => {
    const out = html(h(Button, null, "Save"));
    expect(out).toContain("<button");
    expect(out).toContain('type="button"');
    expect(out).toContain("Save");
  });

  it("passes disabled and aria attributes through", () => {
    const out = html(h(Button, { disabled: true, "aria-label": "Close" }, "x"));
    expect(out).toContain("disabled");
    expect(out).toContain('aria-label="Close"');
  });
});

describe("Chip and StatusChip", () => {
  it("always renders the words, never colour alone", () => {
    expect(html(withChildren(StatusChip, { tone: "held" }, "Held"))).toContain(">Held<");
    expect(html(withChildren(Chip, { tone: "info" }, "Approve"))).toContain(">Approve<");
  });
});

describe("Card", () => {
  it("renders the requested element and a heading in the header", () => {
    const out = html(
      h(
        Card,
        { as: "section", "aria-labelledby": "t" },
        h(CardHeader, { id: "t", title: "Requirements", meta: "2 of 6 done" }),
      ),
    );
    expect(out).toContain("<section");
    expect(out).toContain('<h2 id="t"');
    expect(out).toContain("2 of 6 done");
  });
});

describe("Table", () => {
  it("has a hidden caption, column scopes and sortable headers with aria-sort", () => {
    const out = html(
      h(
        Table,
        { caption: "Files" },
        h(
          TableHead,
          null,
          h(
            TableRow,
            null,
            h(TableHeaderCell, { sort: "ascending", onSort: () => undefined }, "Closes"),
          ),
        ),
        h(TableBody, null, h(TableRow, null, h(TableCell, null, "Dec 22"))),
      ),
    );
    expect(out).toContain('<caption class="sr-only">Files</caption>');
    expect(out).toContain('scope="col"');
    expect(out).toContain('aria-sort="ascending"');
    expect(out).toContain("<button");
  });

  it("scrolls sideways inside a keyboard-focusable region named for the table", () => {
    const out = html(h(Table, { caption: "What each role may do" }));
    // A region that can scroll must be reachable by keyboard, and say what it holds.
    // A <section> with a name is a region.
    expect(out).toMatch(/^<section[^>]*class="overflow-x-auto"/);
    expect(out).toMatch(/^<section[^>]*tabindex="0"/);
    expect(out).toMatch(/^<section[^>]*aria-label="What each role may do"/);
  });

  it("leaves plain headers as text", () => {
    const out = html(
      h(
        Table,
        { caption: "x" },
        h(TableHead, null, h(TableRow, null, h(TableHeaderCell, null, "Status"))),
      ),
    );
    expect(out).not.toContain("<button");
  });
});

describe("Stat", () => {
  it("pairs a term with its number inside a description list", () => {
    const out = html(
      h(StatGroup, null, h(Stat, { label: "Needs you", value: 5, hint: "2 approvals" })),
    );
    expect(out).toContain("<dl");
    expect(out).toContain("<dt");
    expect(out).toContain("Needs you");
    expect(out).toContain("2 approvals");
  });
});

describe("Avatar", () => {
  it("shows initials and is hidden from screen readers", () => {
    const out = html(h(Avatar, { name: "Dana Kim" }));
    expect(out).toContain("DK");
    expect(out).toContain('aria-hidden="true"');
  });
});

describe("ProgressStepper", () => {
  const steps = [
    "Intake",
    "Requirements",
    "Commitment",
    "Chasing",
    "Settlement",
    "Ready to sign",
    "Money gate",
    "Post-closing",
  ].map((label) => ({ id: label, label }));

  it("is an ordered list of the eight stages with one current step", () => {
    const out = html(h(ProgressStepper, { steps, current: 3, label: "Stages" }));
    expect(out).toContain("<ol");
    expect(count(out, "<li")).toBe(8);
    expect(count(out, 'aria-current="step"')).toBe(1);
    expect(out).toContain("Stage 4 of 8");
    expect(out).toContain("current stage");
  });

  it("marks everything done once past the last stage", () => {
    const out = html(h(ProgressStepper, { steps, current: 8, label: "Stages" }));
    expect(count(out, 'aria-current="step"')).toBe(0);
    expect(count(out, ", done")).toBe(8);
  });
});

describe("StepList", () => {
  it("shows detail for done and current steps only", () => {
    const out = html(
      h(StepList, {
        label: "Steps",
        current: 1,
        steps: [
          { id: "a", title: "Contract received", detail: "Dec 4" },
          { id: "b", title: "Collecting documents", detail: "Waiting on the seller" },
          { id: "c", title: "Sign", detail: "Hidden until it is next" },
        ],
      }),
    );
    expect(out).toContain("Dec 4");
    expect(out).toContain("Waiting on the seller");
    expect(out).not.toContain("Hidden until it is next");
    expect(out).toContain("happening now");
  });
});

describe("StepList, a step before the current one that is not done", () => {
  it("is open, shows its detail and is read out as not done yet", () => {
    const out = html(
      h(StepList, {
        label: "Steps",
        current: 2,
        steps: [
          {
            id: "a",
            title: "Waiting for your contract",
            detail: "Not received yet",
            state: "waiting",
          },
          { id: "b", title: "Collecting documents", detail: "Waiting on the seller" },
          { id: "c", title: "Sign" },
        ],
      }),
    );
    expect(out).toContain("Not received yet");
    expect(out).toContain(", not done yet");
    expect(count(out, ", done")).toBe(1);
    expect(count(out, 'aria-current="step"')).toBe(1);
  });
});

describe("Callout", () => {
  it("adds a warning icon for warning and danger only", () => {
    expect(html(withChildren(Callout, { tone: "warning" }, "Check"))).toContain("<svg");
    expect(
      html(withChildren(Callout, { tone: "danger", role: "alert", title: "Held" }, "Call")),
    ).toContain('role="alert"');
    expect(html(withChildren(Callout, { tone: "info" }, "Note"))).not.toContain("<svg");
  });
});

describe("form fields", () => {
  it("connects the label to the control and the hint to the description", () => {
    const out = html(h(Input, { label: "Name", hint: "As on the contract", id: "n" }));
    expect(out).toContain('for="n"');
    expect(out).toContain('id="n"');
    expect(out).toContain('aria-describedby="n-hint"');
  });

  it("shows an error instead of the hint and marks the control invalid", () => {
    const out = html(
      h(
        Select,
        { label: "Lender", hint: "Pick one", error: "Choose a lender", id: "s" },
        h("option", null, "A"),
      ),
    );
    expect(out).toContain('aria-invalid="true"');
    expect(out).toContain('aria-describedby="s-error"');
    expect(out).toContain("Choose a lender");
    expect(out).not.toContain("Pick one");
  });

  it("renders a textarea with rows and generates an id when none is given", () => {
    const out = html(h(Textarea, { label: "Notes", rows: 3 }));
    expect(out).toContain('rows="3"');
    expect(out).toMatch(/for="[^"]+"/);
  });
});

describe("Sidebar and MobileTabBar", () => {
  const brand = { name: "Clearfile", tenant: "Maple Title" };
  const user = { name: "Dana Kim", role: "Closer" };

  it("marks the active item with aria-current and reads badges aloud", () => {
    const out = html(h(Sidebar, { items, activeId: "today", brand, user }));
    expect(out).toContain('aria-label="Main"');
    expect(count(out, 'aria-current="page"')).toBe(1);
    expect(out).toContain("need you");
    expect(out).toContain("Maple Title");
    expect(out).toContain("Dana Kim");
  });

  it("renders a tab bar with 48px targets and no active item when none matches", () => {
    const out = html(h(MobileTabBar, { items, activeId: null }));
    expect(out).toContain("min-h-12");
    expect(count(out, 'aria-current="page"')).toBe(0);
  });

  it("uses a custom link component when given", () => {
    const out = html(h(MobileTabBar, { items, activeId: "files", Link: CustomLink }));
    expect(out).toContain('data-custom="yes"');
  });
});

describe("Tabs", () => {
  it("renders a tablist with the first panel visible", () => {
    const out = html(
      h(Tabs, {
        label: "Add contract",
        tabs: [
          { id: "upload", label: "Upload", content: "Drop here" },
          { id: "paste", label: "Paste", content: "Paste here" },
        ],
      }),
    );
    expect(out).toContain('role="tablist"');
    expect(count(out, 'role="tab"')).toBe(2);
    expect(out).toContain('aria-selected="true"');
    expect(out).toContain("Drop here");
    expect(out).not.toContain("Paste here");
  });

  it("honours defaultTab", () => {
    const out = html(
      h(Tabs, {
        label: "x",
        defaultTab: "b",
        tabs: [
          { id: "a", label: "A", content: "first" },
          { id: "b", label: "B", content: "second" },
        ],
      }),
    );
    expect(out).toContain("second");
    expect(out).not.toContain("first");
  });
});

describe("states", () => {
  it("announces loading politely and hides the placeholder shapes", () => {
    const out = html(h(SkeletonRows, { rows: 3, label: "Loading files" }));
    expect(out).toContain('role="status"');
    expect(out).toContain("Loading files");
    expect(count(out, 'aria-hidden="true"')).toBeGreaterThan(3);
  });

  it("empty state says what is true and offers a next step", () => {
    const out = html(
      h(
        EmptyState,
        { title: "All caught up", action: h("a", { href: "/" }, "Go") },
        "Nothing needs you.",
      ),
    );
    expect(out).toContain("All caught up");
    expect(out).toContain("Nothing needs you.");
    expect(out).toContain(">Go<");
  });

  it("error state is an alert", () => {
    expect(html(h(ErrorState, { title: "Could not load" }))).toContain('role="alert"');
  });
});

describe("Logo", () => {
  it("draws the mark at the size asked for and hides it from screen readers", () => {
    const out = html(h(Logo, { size: 40, className: "flex-none" }));
    expect(out).toContain('width="40"');
    expect(out).toContain('height="40"');
    expect(out).toContain('aria-hidden="true"');
    expect(out).toContain('class="flex-none"');
    expect(out).toContain('viewBox="0 0 64 64"');
  });

  it("defaults to 32 pixels", () => {
    expect(html(h(Logo, {}))).toContain('width="32"');
  });

  it("uses the fixed lavender colours, not the old indigo tile", () => {
    const out = html(h(Logo, {}));
    expect(out).toContain('rx="16" fill="#CFC9FF"');
    expect(out).toContain('stroke="#B4ABF5"');
    expect(out).toContain('stroke="#2A2370"');
    expect(out).toContain('fill="#5B4FD6"');
    expect(out).toContain('fill="#A59CF0"');
    expect(out).not.toContain("#4F46E5");
    expect(out).not.toContain("#fff");
  });
});
