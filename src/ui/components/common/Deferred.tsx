import { Component, type ReactNode, Suspense } from "react";
import { HudButton, Notice } from "../componentWarehouse/HudKit";

interface DeferredProps {
  readonly children: ReactNode;
  readonly loading?: ReactNode;
  readonly failed?: ReactNode;
}

class Contained extends Component<Pick<DeferredProps, "children" | "failed">, { broken: boolean }> {
  override state = { broken: false };

  static getDerivedStateFromError() {
    return { broken: true };
  }

  override componentDidCatch(error: unknown) {
    console.error("A part of the page did not load", error);
  }

  override render() {
    return this.state.broken ? this.props.failed : this.props.children;
  }
}

export function Deferred({ children, loading = null, failed = null }: DeferredProps) {
  return (
    <Contained failed={failed}>
      <Suspense fallback={loading}>{children}</Suspense>
    </Contained>
  );
}

export function PageNotLoaded() {
  return (
    <div className="hud-page flex h-full w-full flex-col items-center justify-center gap-4 px-6">
      <Notice tone="bad" role="alert" className="w-full max-w-md">
        This page did not load. Check your connection.
      </Notice>
      <HudButton variant="primary" onClick={() => { location.reload(); }}>Reload</HudButton>
    </div>
  );
}
