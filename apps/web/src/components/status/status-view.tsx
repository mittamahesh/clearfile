import { Avatar, buttonClasses, Card, Chip, Icon, StepList } from "@clearfile/ui";
import Link from "next/link";
import type { ClientStatusView } from "../../lib/status-view";

function StatusHeader({ view }: { view: ClientStatusView }) {
  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex max-w-[760px] flex-wrap items-center gap-3 px-4 py-3.5 md:px-6">
        <span
          aria-hidden="true"
          className="flex size-8 flex-none items-center justify-center rounded-control bg-indigo-600 text-white"
        >
          <Icon name="logo" size={18} />
        </span>
        <p className="m-0 flex-1 font-medium">{view.tenant}</p>
        <p className="m-0 flex items-center gap-1.5 text-xs text-muted md:text-[13px]">
          <Icon name="lock" size={14} />
          Secure page for {view.buyer}
        </p>
      </div>
    </header>
  );
}

export type StatusViewProps = {
  view: ClientStatusView;
  /** Set when a team member is looking at the client page from the file screen. */
  previewHref?: string | undefined;
};

/** The client status page: plain language, read-only, built for a phone first. */
export function StatusPageView({ view, previewHref }: StatusViewProps) {
  return (
    <div className="min-h-dvh">
      <StatusHeader view={view} />
      {previewHref ? (
        <div className="bg-info-bg text-xs text-info-fg md:text-[13px]">
          <p className="m-0 mx-auto flex max-w-[760px] flex-wrap gap-x-2 px-4 py-2 md:px-6">
            Preview of what your client sees. It is read-only.
            <Link href={previewHref} className="rounded-sm underline">
              Back to the file
            </Link>
          </p>
        </div>
      ) : null}

      <main
        id="main"
        className="mx-auto flex max-w-[760px] flex-col gap-4 px-4 pt-6 pb-14 text-[15px] leading-[1.55] md:gap-6 md:px-6 md:pt-8"
      >
        <div>
          <p className="m-0 text-sm text-muted">Your closing</p>
          <h1 className="m-0 mt-0.5 mb-2 text-[28px] leading-tight font-medium md:text-[30px]">
            {view.address}
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            <Chip tone={view.status.tone}>{view.status.label}</Chip>
            <span className="text-sm text-muted">{view.closingLine}</span>
          </div>
        </div>

        <Card as="section" aria-labelledby="where" padding="lg">
          <h2 id="where" className="m-0 mb-4 text-lg font-medium">
            Where things stand
          </h2>
          <StepList label="Steps to your closing" steps={view.steps} current={view.current} />
        </Card>

        <Card as="section" aria-labelledby="need" padding="lg">
          <h2 id="need" className="m-0 mb-1 text-lg font-medium">
            What we need from you
          </h2>
          <p className="m-0 mb-4 text-sm text-muted">{view.tasksIntro}</p>
          {view.tasks.length > 0 ? (
            <ul className="m-0 flex list-none flex-col gap-3 p-0">
              {view.tasks.map((task, index) => (
                <li
                  key={task.id}
                  className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-line p-3.5 md:p-4"
                >
                  <div className="min-w-60 flex-1">
                    <p className="m-0 font-medium">{task.title}</p>
                    <p className="m-0 text-sm text-muted">{task.detail}</p>
                  </div>
                  <a
                    href={`tel:${view.phone.replace(/\D/g, "")}`}
                    className={buttonClasses({
                      size: "lg",
                      variant: index === 0 ? "primary" : "secondary",
                    })}
                  >
                    {task.action}
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
        </Card>

        <section
          aria-labelledby="safe"
          className="rounded-2xl border border-warning-line bg-warning-bg px-5 py-4 text-warning-fg md:px-6 md:py-5"
        >
          <h2 id="safe" className="m-0 mb-1.5 text-base font-medium">
            Protect your money
          </h2>
          <p className="m-0 mb-3 text-sm">
            We will never change wire instructions by email or text. Before you send any money, call
            us at <span className="whitespace-nowrap">{view.phone}</span> and check the details out
            loud.
          </p>
          <a
            href={`tel:${view.phone.replace(/\D/g, "")}`}
            className={buttonClasses({ size: "lg" })}
          >
            <Icon name="phone" size={16} />
            Call {view.phone}
          </a>
        </section>

        <Card
          as="section"
          aria-labelledby="who"
          padding="lg"
          className="flex flex-wrap items-center gap-4"
        >
          <Avatar name={view.closer.name} size="lg" />
          <div className="min-w-48 flex-1">
            <h2 id="who" className="m-0 text-base font-medium">
              {view.closer.name}
            </h2>
            <p className="m-0 text-sm text-muted">
              Your closer at {view.tenant}. Call and ask for {view.closer.firstName}.
            </p>
          </div>
          <a
            href={`tel:${view.phone.replace(/\D/g, "")}`}
            className={buttonClasses({ size: "lg" })}
          >
            <Icon name="phone" size={16} />
            Call {view.closer.firstName}
          </a>
        </Card>
      </main>
    </div>
  );
}
