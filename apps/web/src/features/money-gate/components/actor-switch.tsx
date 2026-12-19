import { Card } from "@clearfile/ui";
import { actAsAvailable } from "../../../lib/auth/current";
import { switchActorAction } from "../actions";
import type { ActorModel } from "../gate-actor";

/**
 * Who the demo is acting as. In the product this is whoever is signed in; here it lets one person
 * play the processor, the closer and the manager and see what each is allowed to do.
 */
export function ActorSwitch({ actor }: { actor: ActorModel }) {
  // With sign-in on, who you are comes from your sign-in and cannot be switched here.
  if (!actAsAvailable()) return null;
  return (
    <Card as="section" aria-labelledby="acting-as" padding="md">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1 basis-56">
          <h2 id="acting-as" className="m-0 text-base font-medium">
            Acting as {actor.name}
          </h2>
          <p className="m-0 text-[13px] text-muted">
            Each person can do different things. Switch to see who may call, ask, approve and
            authorise.
          </p>
        </div>
        <form
          action={switchActorAction}
          className="flex flex-wrap gap-2"
          aria-label="Choose who you are acting as"
        >
          {actor.people.map((person) => (
            <button
              key={person.role}
              type="submit"
              name="role"
              value={person.role}
              aria-pressed={person.active}
              className="inline-flex min-h-11 flex-col items-start justify-center rounded-control border border-line-control bg-surface px-3.5 text-left text-[13px] leading-tight font-medium hover:bg-hover aria-pressed:border-indigo-600 aria-pressed:bg-indigo-50 aria-pressed:text-indigo-800 md:min-h-10"
            >
              {person.name}
              <span className="text-xs font-normal text-muted">{person.roleLabel}</span>
            </button>
          ))}
        </form>
      </div>
    </Card>
  );
}
