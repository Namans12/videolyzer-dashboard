import { Component } from "react";
import type { ReactNode } from "react";
import { ErrorBox } from "../ui";

/** `label` names the screen in the error sentence; the default keeps the Suite tab's wording. */
export class SuiteBoundary extends Component<{ children: ReactNode; label?: string }, { hasError: boolean }> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return <div>
        <ErrorBox message={`${this.props.label ?? "The Suite screen"} hit an unexpected error. Use Advanced > Analyze, or reload the page.`} />
        <button type="button" className="secondary-button suite-btn" onClick={() => this.setState({ hasError: false })}>Try again</button>
      </div>;
    }
    return this.props.children;
  }
}
