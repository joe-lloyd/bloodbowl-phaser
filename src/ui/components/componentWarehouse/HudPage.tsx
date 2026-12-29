import React, { useContext } from "react";
import { Link } from "react-router-dom";
import { InsideMenuShell } from "./pageFrame";
import { hudButtonClass } from "./HudButton";
import { cx, toneText, type HudTone } from "./hudTone";
import { Panel, PanelHeader } from "./HudPanel";
import { Title } from "./HudTitle";

const PAGE_WIDTH = {
  narrow: "max-w-[640px]",
  medium: "max-w-[960px]",
  wide: "max-w-[1240px]",
} as const;

export function PageShell({
  children,
  width = "wide",
  actionBar,
  className,
}: {
  children: React.ReactNode;
  width?: keyof typeof PAGE_WIDTH;

  actionBar?: React.ReactNode;
  className?: string;
}) {
  const framed = useContext(InsideMenuShell);
  const pageWidth = PAGE_WIDTH[framed ? "wide" : width];
  return (
    <div
      className={cx(
        "flex flex-col",
        framed
          ? "min-h-full"
          : "hud-page hud-scroll h-[100dvh] overflow-y-auto pointer-events-auto pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)]"
      )}
    >
      <main
        className={cx(
          "mx-auto w-full flex-1 px-6 pb-12 pt-8 lg:px-10 phone:px-4 phone:pb-6 phone:pt-4",
          pageWidth,
          className
        )}
      >
        {children}
      </main>
      {actionBar && (
        <div data-scroll-cover className="sticky bottom-0 z-40 border-t border-hud-gold/25 bg-hud-sunk/95 pb-[var(--safe-bottom)] backdrop-blur-sm">
          <div
            className={cx(
              "mx-auto flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-2 px-6 py-3 lg:px-10 phone:flex-nowrap phone:px-4 phone:py-2 phone:[&_button]:px-3 phone:[&_button]:text-hud-base",
              pageWidth
            )}
          >
            {actionBar}
          </div>
        </div>
      )}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  back,
  actions,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;

  back?: BackTarget;
  actions?: React.ReactNode;
}) {
  return (
    <header className="mb-8 phone:mb-4">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <WithBack back={back}>
          <div className="min-w-0">
            <Title level="page" as="h1">
              {title}
            </Title>
            {subtitle && (
              <p className="mt-2 max-w-2xl font-hud-body text-hud-base text-hud-dim">
                {subtitle}
              </p>
            )}
          </div>
        </WithBack>
        {actions && (
          <div className="flex flex-wrap items-center gap-3">{actions}</div>
        )}
      </div>
      <div
        aria-hidden
        className="mt-5 h-[3px] bg-gradient-to-r from-hud-blood via-hud-gold/60 to-transparent"
      />
    </header>
  );
}

export type BackTarget =
  | { label: string; to: string; onClick?: never }
  | { label: string; onClick: () => void; to?: never };

const BACK_CLASS = cx(hudButtonClass("ghost", "xs"), "h-11 w-11 shrink-0");

function Chevron() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="h-6 w-6 fill-none stroke-current"
      strokeWidth={2.4}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M15 5 8 12l7 7" />
    </svg>
  );
}

function BackLink({ label, ...target }: BackTarget) {
  const content = (
    <>
      <Chevron />
      <span className="sr-only">{label}</span>
    </>
  );
  if (target.to !== undefined) {
    return (
      <Link to={target.to} className={BACK_CLASS} title={label} data-pad-back="">
        {content}
      </Link>
    );
  }
  return (
    <button type="button" onClick={target.onClick} className={BACK_CLASS} title={label} data-pad-back="">
      {content}
    </button>
  );
}

export function WithBack({
  back,
  children,
}: {
  back: BackTarget | undefined;
  children: React.ReactNode;
}) {
  if (!back) return children;
  return (
    <div className="flex min-w-0 items-center gap-3 phone:gap-2">
      <BackLink {...back} />
      {children}
    </div>
  );
}

export function Section({
  title,
  aside,
  accent,
  children,
  className,
  bodyClassName,
}: {
  title: React.ReactNode;
  aside?: React.ReactNode;
  accent?: HudTone | { color: string } | undefined;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <Panel as="section" accent={accent} className={cx("mb-6", className)}>
      <PanelHeader as="h2" title={title} aside={aside} className="px-4" />
      <div className={cx("p-4", bodyClassName)}>{children}</div>
    </Panel>
  );
}

export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: React.ReactNode;
  hint?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={cx("flex min-w-0 flex-col gap-1.5", className)}>
      <span className="hud-label">{label}</span>
      {children}
      {hint && <span className="text-hud-sm text-hud-mute">{hint}</span>}
    </label>
  );
}

const NOTICE_EDGE: Record<HudTone, string> = {
  gold: "border-l-hud-gold",
  blood: "border-l-hud-blood-hot",
  good: "border-l-hud-good",
  bad: "border-l-hud-bad",
  warn: "border-l-hud-warn",
  info: "border-l-hud-info",
  skill: "border-l-hud-skill",
  neutral: "border-l-hud-edge",
};

export function Notice({
  tone = "neutral",
  title,
  children,
  role,
  className,
}: {
  tone?: HudTone;
  title?: React.ReactNode;
  children?: React.ReactNode;
  role?: "alert" | "status";
  className?: string;
}) {
  return (
    <div
      role={role}
      className={cx(
        "rounded-hud border border-l-[3px] border-white/10 bg-black/35 px-4 py-3 font-hud-body text-hud-sm text-hud-bone",
        NOTICE_EDGE[tone],
        className
      )}
    >
      {title && (
        <p
          className={cx(
            "font-hud-label text-hud-base font-bold uppercase tracking-[0.06em]",
            tone === "neutral" ? "text-hud-bone" : toneText(tone)
          )}
        >
          {title}
        </p>
      )}
      {children && <div className={title ? "mt-1" : undefined}>{children}</div>}
    </div>
  );
}

export function EmptyState({
  title,
  titleAs: Heading = "h2",
  children,
  action,
  className,
}: {
  title: React.ReactNode;
  titleAs?: "h2" | "h3" | "p";
  children?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cx(
        "flex flex-col items-center justify-center rounded-hud border border-dashed border-hud-gold/30 bg-black/25 px-6 py-12 text-center",
        className
      )}
    >
      <Title level="card" as={Heading}>
        {title}
      </Title>
      {children && (
        <div className="mt-2 max-w-md font-hud-body text-hud-base text-hud-dim">
          {children}
        </div>
      )}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

export const hudChoiceClass = (selected: boolean) =>
  cx(
    "rounded-hud border text-left transition-[background-color,border-color,box-shadow] duration-150 ease-bb",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hud-gold focus-visible:ring-offset-2 focus-visible:ring-offset-hud-ink",
    "disabled:cursor-not-allowed disabled:opacity-45",
    selected
      ? "border-hud-gold bg-hud-raise shadow-hud-glow"
      : "border-white/10 bg-black/30 enabled:hover:border-hud-gold/60 enabled:hover:bg-hud-raise/70"
  );
