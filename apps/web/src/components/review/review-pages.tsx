"use client";

import { useEffect, useRef } from "react";
import { lineViews } from "../../lib/highlight";
import type { Focus } from "../../lib/workspace/review-model";

export type ReviewPage = { page: number; lines: string[]; scan: boolean };

/** The document's own text, page by page, with the quote the picked value came from marked. */
export function ReviewPages({
  pages,
  focus,
  guess,
}: {
  pages: ReviewPage[];
  focus: Focus | null;
  guess: boolean;
}) {
  const box = useRef<HTMLElement>(null);
  const first = useRef(true);

  // When a person picks another field, bring its quote into view (not on first paint).
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const mark = focus === null ? null : box.current?.querySelector("mark");
    if (!mark) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    mark.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
  }, [focus]);

  return (
    <section
      ref={box}
      aria-label="Document text"
      className="min-w-0 rounded-control border border-line bg-row-hover px-5 py-4 text-[13px] leading-relaxed"
    >
      {pages.map((page) => {
        const here = focus?.page === page.page;
        return (
          <div key={page.page} className="mb-5 last:mb-0">
            <p className="m-0 mb-1.5 text-xs font-medium text-muted">
              Page {page.page} of {pages.length}
              {here ? (guess ? " · probably here" : " · the quote is here") : ""}
            </p>
            {page.scan ? (
              <p className="m-0 mb-1.5 text-xs text-review-fg">
                A scanned page: the AI read this text from a picture and may have made mistakes.
                Check every value against the original.
              </p>
            ) : null}
            {lineViews(page.page, page.lines, here ? (focus?.quote ?? null) : null).map((line) => (
              <p key={line.key} className="m-0 min-h-[1.4em] font-mono text-[12.5px] break-words">
                {line.parts.map((part) =>
                  part.hit ? (
                    <mark
                      key={part.key}
                      className="rounded-sm bg-highlight-bg px-0.5 text-highlight-fg"
                    >
                      {part.text}
                    </mark>
                  ) : (
                    <span key={part.key}>{part.text}</span>
                  ),
                )}
              </p>
            ))}
          </div>
        );
      })}
    </section>
  );
}
