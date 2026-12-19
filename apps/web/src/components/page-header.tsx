import Link from "next/link";
import type { ReactNode } from "react";

export type PageHeaderProps = {
  title: ReactNode;
  /** Breadcrumb trail ending at the current page, for example [{ label: "Files", href: "/files" }]. */
  crumbs?: Array<{ label: string; href?: string }>;
  subtitle?: ReactNode;
  /** Chips next to the title. */
  chips?: ReactNode;
  actions?: ReactNode;
};

export function PageHeader({ title, crumbs, subtitle, chips, actions }: PageHeaderProps) {
  return (
    <header>
      {crumbs && crumbs.length > 0 ? (
        <nav aria-label="Breadcrumb" className="text-[13px] text-muted">
          <ol className="m-0 flex list-none flex-wrap gap-x-1 p-0">
            {crumbs.map((crumb, index) => (
              <li key={crumb.label} className="min-w-0 break-words">
                {crumb.href ? (
                  <Link href={crumb.href} className="rounded-sm hover:underline">
                    {crumb.label}
                  </Link>
                ) : (
                  <span aria-current="page">{crumb.label}</span>
                )}
                {index < crumbs.length - 1 ? <span aria-hidden="true"> /</span> : null}
              </li>
            ))}
          </ol>
        </nav>
      ) : null}
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="m-0 max-w-full min-w-0 text-2xl leading-tight font-medium break-words md:text-[28px]">
          {title}
        </h1>
        {chips}
        <div className="flex-1" />
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {subtitle ? <p className="m-0 mt-1.5 text-sm text-muted md:text-[15px]">{subtitle}</p> : null}
    </header>
  );
}
