import { Callout, Card, CardHeader, Chip } from "@clearfile/ui";
import type { ReactNode } from "react";
import type { PayoffSectionModel } from "../../lib/workspace/payoff-model";
import { LinkButton } from "../link-button";
import { AcceptReadForm, AmountForm, InstructionsForm, LenderForm } from "./payoff-forms";

function Block({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3 border-t border-line px-5 py-4">
      <h3 id={id} className="m-0 text-sm font-medium">
        {title}
      </h3>
      {children}
    </section>
  );
}

const Muted = ({ children }: { children: ReactNode }) => (
  <p className="m-0 text-[13px] text-muted">{children}</p>
);

function Facts({ rows }: { rows: { label: string; value: string }[] }) {
  return (
    <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[13px]">
      {rows.map((row) => (
        <div key={row.label} className="contents">
          <dt className="text-muted">{row.label}</dt>
          <dd className="m-0 min-w-0 break-words">{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function InstructionsSummary({ model }: { model: PayoffSectionModel }) {
  const { instructions } = model;
  if (instructions === null) {
    return <Muted>No payment instructions yet. Nothing can be paid until some are entered.</Muted>;
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Chip tone={instructions.tone}>{instructions.label}</Chip>
        <span className="text-[13px] text-muted">{instructions.detail}</span>
      </div>
      <Facts rows={instructions.rows} />
      {instructions.partial === null ? null : (
        <Callout tone="warning">{instructions.partial}</Callout>
      )}
      {instructions.entry === null ? null : <Muted>{instructions.entry}</Muted>}
    </div>
  );
}

function ReadSummary({ model }: { model: PayoffSectionModel }) {
  const { read } = model;
  if (read === null) return null;
  return (
    <section
      className="flex flex-col gap-2 rounded-control bg-row-hover p-3"
      aria-label="Read from the wire document"
    >
      <p className="m-0 text-[13px] font-medium">Read from the wire document</p>
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-[13px]">
        {read.rows.map((row) => (
          <li key={row.label}>
            <span className="text-muted">{row.label}: </span>
            <span>{row.value}</span>
            {row.page === null ? null : (
              <span className="text-muted">
                {" "}
                (page {row.page}, “{row.quote}”)
              </span>
            )}
          </li>
        ))}
      </ul>
      {read.problem !== null ? (
        <Callout tone="warning">{read.problem}</Callout>
      ) : read.inUse ? (
        <Muted>You accepted these. They are the instructions above.</Muted>
      ) : model.mayEnter ? (
        <>
          <Muted>
            Read them against the document yourself. Accepting them does not verify them: a phone
            check is still needed.
          </Muted>
          <AcceptReadForm model={model} />
        </>
      ) : null}
    </section>
  );
}

/**
 * The payoff lender, the phone number kept for call-backs, the expected payoff and the payment
 * instructions of a file in a live workspace. Only a closer or a manager may enter them, and the
 * server checks that again. Instructions always arrive as "needs verifying". Account and routing
 * numbers show only their last digits.
 */
export function PayoffCard({ model }: { model: PayoffSectionModel }) {
  return (
    <Card
      as="section"
      id="payoff"
      aria-labelledby="payoff-h"
      padding="none"
      className="scroll-mt-4"
    >
      <CardHeader
        id="payoff-h"
        title="Payoff and payment details"
        meta="Typed in by a person. Nothing here moves money."
        actions={
          model.lender === null ? null : (
            <LinkButton href={`/money?file=${model.slug}`}>Money gate</LinkButton>
          )
        }
      />
      {model.mayEnter ? null : (
        <div className="px-5 pb-4">
          <Callout tone="info">
            Only a closer or a manager can add or change these details. You can see what is entered.
          </Callout>
        </div>
      )}
      <Block id="payoff-lender" title="Payoff lender">
        {model.lender === null ? (
          <Muted>No payoff lender yet. Add one and this file appears on the money gate.</Muted>
        ) : (
          <Facts
            rows={[
              { label: "Lender", value: model.lender.name },
              { label: "Phone on file", value: model.lender.phone ?? "None yet" },
              { label: "Number entered", value: model.lender.entry },
            ]}
          />
        )}
        {model.mayEnter ? <LenderForm model={model} /> : null}
      </Block>
      <Block id="payoff-amount" title="Payoff amount">
        <Facts
          rows={[
            { label: "Expected payoff", value: model.amount.display },
            ...(model.amount.entry === null
              ? []
              : [{ label: "Entered", value: model.amount.entry }]),
          ]}
        />
        <Muted>
          This is the figure you expect. The payoff letter, once it is read, sets what is paid, and
          is checked against this.
        </Muted>
        {model.mayEnter ? <AmountForm model={model} /> : null}
      </Block>
      <Block id="payoff-instructions" title="Payment instructions">
        <InstructionsSummary model={model} />
        <ReadSummary model={model} />
        {model.mayEnter ? <InstructionsForm model={model} /> : null}
        {model.mayEnter ? (
          <Muted>
            A changed account is always held until a person phones the lender at the number on file.
            Only the last four digits of an account number are kept.
          </Muted>
        ) : null}
      </Block>
    </Card>
  );
}
