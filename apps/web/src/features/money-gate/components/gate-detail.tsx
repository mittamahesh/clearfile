import { Callout, StatusChip } from "@clearfile/ui";
import { LinkButton } from "../../../components/link-button";
import type { GateModel } from "../gate-model";
import { ActorSwitch } from "./actor-switch";
import { ChecksCard } from "./checks-card";
import { InstructionsCard } from "./instructions-card";
import { NextSteps } from "./next-steps";
import { PaymentCard } from "./payment-card";

/** The money gate for one release. The actions are on the right, the evidence on the left. */
export function GateDetail({ model }: { model: GateModel }) {
  const locked = !model.canRelease && model.status.tone !== "waiting";
  return (
    <section aria-labelledby="gate-title" className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 id="gate-title" className="m-0 text-xl font-medium md:text-2xl">
          {model.address}
        </h2>
        <StatusChip tone={locked ? "held" : model.status.tone}>
          {locked ? "Release locked" : model.status.label}
        </StatusChip>
        <div className="flex-1" />
        <LinkButton href={`/files/${model.slug}`}>Open file</LinkButton>
        <LinkButton href={`/files/${model.slug}/settlement`}>Settlement</LinkButton>
      </div>
      {model.alert ? (
        <Callout tone="danger" title={model.alert.title}>
          {model.alert.body}
        </Callout>
      ) : null}
      <ActorSwitch actor={model.actor} />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          <PaymentCard model={model} />
          <ChecksCard checks={model.checks} />
        </div>
        <div className="flex min-w-0 flex-col gap-6 max-lg:order-first">
          <InstructionsCard instructions={model.instructions} />
          <NextSteps model={model} />
        </div>
      </div>
    </section>
  );
}
