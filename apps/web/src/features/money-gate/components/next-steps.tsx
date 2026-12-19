import { Callout, Card, cx, Icon, Input } from "@clearfile/ui";
import type { ReactNode } from "react";
import {
  approveAction,
  authoriseAction,
  recordCallAction,
  requestAction,
  verifyAction,
} from "../actions";
import type { Ability } from "../gate-actor";
import { AUTHORISED_COPY } from "../gate-copy";
import type { GateModel } from "../gate-model";
import type { StepModel } from "../gate-steps";
import { ActionForm, type GateAction } from "./action-form";
import { SubmitButton } from "./submit-button";

function Why({ id, ability }: { id: string; ability: Ability }) {
  return ability.reason ? (
    <p id={id} className="m-0 mt-2 text-xs text-muted md:text-[13px]">
      {ability.reason}
    </p>
  ) : null;
}

type ButtonStepProps = {
  action: GateAction;
  fileId: string;
  ability: Ability;
  label: string;
  stepId: StepModel["id"];
};

function ButtonStep({ action, fileId, ability, label, stepId }: ButtonStepProps) {
  const why = `${stepId}-why`;
  return (
    <ActionForm action={action} fileId={fileId} className="mt-3">
      <SubmitButton
        variant="primary"
        disabled={!ability.enabled}
        aria-describedby={ability.reason ? why : undefined}
      >
        {label}
      </SubmitButton>
      <Why id={why} ability={ability} />
    </ActionForm>
  );
}

function CallStep({ model }: { model: GateModel }) {
  const { actor, phones, callBack } = model;
  return (
    <ActionForm
      action={recordCallAction}
      fileId={model.fileId}
      className="mt-3 flex flex-col gap-3"
    >
      {phones.length > 0 ? (
        <div className="rounded-control bg-waiting-bg px-3.5 py-2.5 text-[13px] text-waiting-fg">
          <p className="m-0 font-medium">Numbers on file</p>
          <ul className="m-0 mt-1 flex list-none flex-col gap-0.5 p-0">
            {phones.map((p) => (
              <li key={p.phone} className="flex items-center gap-2">
                <Icon name="phone" size={14} />
                <span>
                  {p.name}, <span className="font-medium">{p.phone}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {callBack && !callBack.counts ? (
        <Callout tone="warning">
          {callBack.by} dialled {callBack.phone}. That does not count. Call a number on file.
        </Callout>
      ) : null}
      <Input
        label="Number you dialled"
        name="phone"
        inputMode="tel"
        autoComplete="off"
        disabled={!actor.callBack.enabled}
        hint="Use a number already on file, never one from the email."
      />
      <Input
        label="Call notes"
        name="note"
        autoComplete="off"
        disabled={!actor.callBack.enabled}
        placeholder="Spoke with a payoff specialist"
      />
      <div>
        <SubmitButton variant="primary" disabled={!actor.callBack.enabled}>
          Record the call
        </SubmitButton>
        <Why id="call-why" ability={actor.callBack} />
      </div>
    </ActionForm>
  );
}

function ApproveStep({ model }: { model: GateModel }) {
  const { approvals, actor } = model;
  const first = actor.name.split(" ")[0];
  return (
    <div className="mt-3">
      {approvals.requestedBy ? (
        <p className="m-0 text-[13px]">
          Asked by <span className="font-medium">{approvals.requestedBy}</span>. Approved by{" "}
          <span className="font-medium">
            {approvals.approvers.length > 0 ? approvals.approvers.join(" and ") : "no one yet"}
          </span>
          .
        </p>
      ) : null}
      {approvals.voided.map((line) => (
        <Callout key={line} tone="warning" className="mt-2">
          {line} Another person has to approve.
        </Callout>
      ))}
      {approvals.requestedBy && actor.eligibleApprovers < approvals.required ? (
        <Callout tone="warning" className="mt-2">
          Only {actor.eligibleApprovers} {actor.eligibleApprovers === 1 ? "person" : "people"} can
          approve this release, and it needs {approvals.required}.
        </Callout>
      ) : null}
      <ButtonStep
        action={approveAction}
        fileId={model.fileId}
        ability={actor.approve}
        label={`Approve as ${first}`}
        stepId="approve"
      />
    </div>
  );
}

function stepControl(step: StepModel, model: GateModel): ReactNode {
  const { actor } = model;
  switch (step.id) {
    case "call":
      return <CallStep model={model} />;
    case "verify":
      return (
        <ButtonStep
          action={verifyAction}
          fileId={model.fileId}
          ability={actor.verify}
          label="Verify the new instructions"
          stepId="verify"
        />
      );
    case "request":
      return (
        <>
          {model.approvals.requestGone ? (
            <Callout tone="warning" className="mb-2">
              {model.approvals.requestGone}
            </Callout>
          ) : null}
          <ButtonStep
            action={requestAction}
            fileId={model.fileId}
            ability={actor.request}
            label="Ask for the release"
            stepId="request"
          />
        </>
      );
    case "approve":
      return <ApproveStep model={model} />;
    case "authorise":
      return (
        <ButtonStep
          action={authoriseAction}
          fileId={model.fileId}
          ability={actor.authorise}
          label="Authorise release"
          stepId="authorise"
        />
      );
  }
}

/**
 * What to do, in order. Each step shows what is true now, and a control while it is still to
 * do. A control that is not allowed right now is disabled and says why.
 */
export function NextSteps({ model }: { model: GateModel }) {
  const heading = model.authorised
    ? "Release cleared"
    : model.canRelease
      ? "Ready to authorise"
      : "To clear the hold";
  return (
    <Card as="section" aria-labelledby="next" padding="lg">
      <h2 id="next" className="m-0 text-base font-medium">
        {heading}
      </h2>
      <ol
        aria-label="Steps to clear the hold"
        className="m-0 mt-4 flex list-none flex-col gap-5 p-0"
      >
        {model.steps.map((step, index) => (
          <li
            key={step.id}
            aria-current={step.state === "current" ? "step" : undefined}
            className="flex items-start gap-3.5"
          >
            <span
              className={cx(
                "box-border flex size-7 flex-none items-center justify-center rounded-full text-[13px] font-medium",
                step.state === "done" && "border border-accent bg-fill text-on-fill",
                step.state === "current" && "border-2 border-accent bg-surface text-accent",
                step.state === "upcoming" && "border border-line-control text-muted",
              )}
            >
              {step.state === "done" ? <Icon name="check" size={15} /> : index + 1}
            </span>
            <div className="min-w-0 flex-1">
              <p className="m-0 font-medium">
                {step.title}
                {step.state === "done" ? <span className="sr-only">, done</span> : null}
                {step.state === "current" ? <span className="sr-only">, next</span> : null}
              </p>
              <p className="m-0 text-xs text-muted md:text-[13px]">
                {step.who}. {step.detail}
              </p>
              {step.state === "current" || (step.id === "authorise" && step.state !== "done")
                ? stepControl(step, model)
                : null}
            </div>
          </li>
        ))}
      </ol>
      {model.authorised ? (
        <p
          role="status"
          className="m-0 mt-5 flex items-center gap-2.5 rounded-control bg-clear-bg px-3.5 py-3 text-[13px] font-medium text-clear-fg"
        >
          <Icon name="check" size={16} className="flex-none" />
          {AUTHORISED_COPY}
        </p>
      ) : (
        <p className="m-0 mt-5 flex items-center gap-2.5 rounded-control bg-waiting-bg px-3.5 py-3 text-[13px] text-waiting-fg">
          <Icon name="lock" size={16} className="flex-none" />
          {model.canRelease
            ? "Every check passes. Authorising records your decision. Funds are sent by the bank portal."
            : "Release is locked until the checks pass."}
        </p>
      )}
    </Card>
  );
}
