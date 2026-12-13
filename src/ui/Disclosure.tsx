import type { ReactNode } from "react";

export function Disclosure({ summary, children, open, className, summaryClassName }: {
  summary: ReactNode;
  children: ReactNode;
  open?: boolean;
  className?: string;
  summaryClassName?: string;
}) {
  return (
    <details className={className ? `ui-disclosure ${className}` : "ui-disclosure"} open={open}>
      <summary className={summaryClassName}>{summary}</summary>
      <div>{children}</div>
    </details>
  );
}
