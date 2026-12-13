import type { ReactNode } from "react";
import { Disclosure } from "./Disclosure";

export function Notice({ children, more }: { children: ReactNode; more?: ReactNode }) {
  return (
    <div className="ui-notice">
      <p>{children}</p>
      {more ? <Disclosure summary="Why?">{more}</Disclosure> : null}
    </div>
  );
}
