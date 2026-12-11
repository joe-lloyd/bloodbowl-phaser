import { Chip } from "../../src/ui/components/componentWarehouse/HudBits";
import { cx } from "../../src/ui/components/componentWarehouse/hudTone";
import { Button } from "../../src/ui/components/common/NativeControls";
import type { XrayOption, XrayParts } from "../boundary/schemas";
import { PICK, REST, type Paint, withSign } from "./xrayPaint";

const SHOWN = 10;
const FAINT = 0.05;

const swatchOf = (name: string, paint: Paint) =>
  name === "rest" ? REST : paint.weight(name);

interface Part {
  name: string;
  value: number;
}

interface Scale {
  below: number;
  above: number;
}

function partsOf(parts: XrayParts, option: XrayOption): Part[] {
  const own = parts[option.key] ?? {};
  const listed = Object.entries(own).map(([name, value]) => ({
    name,
    value,
  }));
  const rest = option.value - listed.reduce((sum, p) => sum + p.value, 0);
  return [...listed, { name: "rest", value: rest }];
}

const total = (parts: readonly Part[], sign: 1 | -1) =>
  parts.reduce((sum, p) => sum + Math.max(0, sign * p.value), 0);

function StackedBar({
  parts,
  scale,
  paint,
}: {
  parts: readonly Part[];
  scale: Scale;
  paint: Paint;
}) {
  const span = scale.below + scale.above;
  const zero = (scale.below / span) * 100;
  const side = (sign: 1 | -1) => {
    let at = 0;
    return parts
      .filter((p) => sign * p.value > 0)
      .sort((a, b) => Number(a.name === "rest") - Number(b.name === "rest"))
      .map((p) => {
        const width = (Math.abs(p.value) / span) * 100;
        at += width;
        const edge =
          sign > 0
            ? { left: `${String(zero + at - width)}%` }
            : { right: `${String(100 - zero + at - width)}%` };
        return (
          <span
            key={p.name}
            title={`${paint.label(p.name)} ${withSign(p.value)}`}
            className="absolute inset-y-0"
            style={{
              ...edge,
              width: `${String(width)}%`,
              background: swatchOf(p.name, paint),
            }}
          />
        );
      });
  };
  return (
    <span
      className="relative block h-3 w-full rounded-sm bg-black/40"
      aria-hidden
    >
      {side(1)}
      {side(-1)}
      <span
        className="absolute -inset-y-0.5 w-0.5 bg-hud-bone"
        style={{ left: `${String(zero)}%` }}
      />
    </span>
  );
}

function gapsBetween(pick: readonly Part[], other: readonly Part[]): Part[] {
  const of = (list: readonly Part[], name: string) =>
    list.find((p) => p.name === name)?.value ?? 0;
  const names = new Set([...pick, ...other].map((p) => p.name));
  const gaps = [...names]
    .map((name) => ({ name, value: of(pick, name) - of(other, name) }))
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  const weights = gaps.filter((g) => g.name !== "rest");
  const shown = weights
    .filter((g) => Math.abs(g.value) >= FAINT)
    .slice(0, SHOWN);
  const tail = weights.filter((g) => !shown.includes(g));
  const others = {
    name: "others",
    value: tail.reduce((sum, g) => sum + g.value, 0),
  };
  return [
    ...shown,
    ...(tail.length > 0 ? [others] : []),
    ...gaps.filter((g) => g.name === "rest" && Math.abs(g.value) >= FAINT),
  ];
}

function GapBar({
  gap,
  most,
  colour,
}: {
  gap: Part;
  most: number;
  colour: string;
}) {
  const width = `${String((Math.abs(gap.value) / most) * 50)}%`;
  const bar =
    gap.value > 0
      ? { left: "50%", width, background: PICK }
      : { right: "50%", width, background: colour };
  return (
    <span className="relative h-4">
      <span
        className="absolute inset-y-0 rounded-sm"
        style={gap.name === "rest" ? { ...bar, background: REST } : bar}
      />
      <span className="absolute -inset-y-1 left-1/2 w-px bg-hud-mute" />
    </span>
  );
}

const one = (value: number) => value.toFixed(1);

function GapRow({
  gap,
  most,
  colour,
  paint,
}: {
  gap: Part;
  most: number;
  colour: string;
  paint: Paint;
}) {
  const label = paint.label(gap.name);
  return (
    <span className="contents">
      <span
        className="flex min-w-0 items-center gap-2 text-hud-sm"
        title={label}
      >
        <span
          className="h-2.5 w-2.5 shrink-0 rounded-sm"
          style={{ background: swatchOf(gap.name, paint) }}
        />
        <span className="truncate">{label}</span>
      </span>
      <GapBar gap={gap} most={most} colour={colour} />
      <span
        className="text-right font-hud-label text-hud-base font-bold"
        style={{ color: gap.value > 0 ? PICK : colour }}
      >
        {withSign(gap.value)}
      </span>
    </span>
  );
}

function WhyThePickWins({
  pick,
  other,
  parts,
  paint,
}: {
  pick: XrayOption;
  other: XrayOption;
  parts: XrayParts;
  paint: Paint;
}) {
  const gaps = gapsBetween(partsOf(parts, pick), partsOf(parts, other));
  const most = Math.max(0.1, ...gaps.map((g) => Math.abs(g.value)));
  const colour = paint.option(other.key);
  return (
    <div
      className="mt-3 rounded-hud border border-white/10 bg-black/25 p-3"
      data-why={other.key}
    >
      <div className="mb-2 grid grid-cols-[12.5rem_minmax(0,1fr)_4rem] gap-x-3 font-hud-label text-hud-xs font-bold uppercase tracking-[0.1em]">
        <span className="text-hud-mute">Favours</span>
        <span className="flex justify-between gap-2 whitespace-nowrap">
          <span style={{ color: colour }}>← this option</span>
          <span className="text-hud-gold">the pick →</span>
        </span>
      </div>
      <div className="grid grid-cols-[12.5rem_minmax(0,1fr)_4rem] items-center gap-x-3 gap-y-1.5">
        {gaps.map((gap) => (
          <GapRow
            key={gap.name}
            gap={gap}
            most={most}
            colour={colour}
            paint={paint}
          />
        ))}
        <span className="border-t border-white/10 pt-2 font-hud-label font-bold">
          The pick leads by
        </span>
        <span className="border-t border-white/10 pt-2 text-hud-sm text-hud-dim">
          This action {one(pick.own)} against {one(other.own)}, the rest of the
          turn {one(pick.value - pick.own)} against{" "}
          {one(other.value - other.own)}
        </span>
        <span className="border-t border-white/10 pt-2 text-right font-hud-label text-hud-lg font-bold text-hud-gold">
          {withSign(pick.value - other.value, 2)}
        </span>
      </div>
    </div>
  );
}

function PickParts({
  pick,
  parts,
  paint,
}: {
  pick: XrayOption;
  parts: XrayParts;
  paint: Paint;
}) {
  const rows = gapsBetween(partsOf(parts, pick), []);
  return (
    <div
      className="mt-3 grid grid-cols-[0.75rem_minmax(0,1fr)_4rem] gap-x-2 gap-y-0.5 text-hud-sm"
      data-why={pick.key}
    >
      {rows.map((p) => (
        <span key={p.name} className="contents">
          <span
            className="mt-1 h-2.5 w-2.5 rounded-sm"
            style={{
              background: swatchOf(p.name, paint),
            }}
          />
          <span className="text-hud-dim">{paint.label(p.name)}</span>
          <span className="text-right">{withSign(p.value)}</span>
        </span>
      ))}
      <span />
      <span className="text-hud-dim">
        This action, then the rest of the turn
      </span>
      <span className="text-right">
        {one(pick.own)} + {one(pick.value - pick.own)}
      </span>
    </div>
  );
}

function OptionHead({
  option,
  paint,
  isPick,
}: {
  option: XrayOption;
  paint: Paint;
  isPick: boolean;
}) {
  return (
    <span className="flex items-baseline gap-2">
      <span
        className="h-2.5 w-2.5 shrink-0 rounded-sm"
        style={{ background: paint.option(option.key) }}
      />
      <span
        className={cx(
          "min-w-0 flex-1 font-hud-label text-hud-base font-bold",
          isPick && "text-hud-gold"
        )}
      >
        {paint.name(option.key)}
      </span>
      <Chip>{option.tier}</Chip>
      <span className="w-14 text-right font-hud-label text-hud-lg font-bold">
        {one(option.value)}
      </span>
    </span>
  );
}

interface RowProps {
  option: XrayOption;
  pick: XrayOption;
  parts: XrayParts;
  scale: Scale;
  paint: Paint;
  open: boolean;
  onOpen: (key: string) => void;
}

function OptionRow({
  option,
  pick,
  parts,
  scale,
  paint,
  open,
  onOpen,
}: RowProps) {
  const isPick = option.key === pick.key;
  return (
    <li className="py-2.5" data-option={option.key}>
      <Button
        type="button"
        className="block w-full text-left"
        aria-expanded={open}
        onClick={() => {
          onOpen(option.key);
        }}
      >
        <OptionHead option={option} paint={paint} isPick={isPick} />
        {option.also.length > 0 && (
          <span className="ml-[1.1rem] block text-hud-xs text-hud-mute">
            {option.also.length} more squares
          </span>
        )}
        <span className="mt-1.5 block pl-[1.1rem]">
          <StackedBar
            parts={partsOf(parts, option)}
            scale={scale}
            paint={paint}
          />
        </span>
      </Button>
      {open && isPick && <PickParts pick={pick} parts={parts} paint={paint} />}
      {open && !isPick && (
        <WhyThePickWins
          pick={pick}
          other={option}
          parts={parts}
          paint={paint}
        />
      )}
    </li>
  );
}

interface ListProps {
  options: readonly XrayOption[];
  parts: XrayParts;
  paint: Paint;
  opened: string | null;
  onOpen: (key: string) => void;
}

export function XrayOptions({
  options,
  parts,
  paint,
  opened,
  onOpen,
}: ListProps) {
  const pick = options[0];
  if (!pick)
    return <p className="text-hud-dim">The planner offers nothing here.</p>;
  const all = options.map((o) => partsOf(parts, o));
  const scale = {
    below: Math.max(1, ...all.map((list) => total(list, -1))),
    above: Math.max(1, ...all.map((list) => total(list, 1))),
  };
  return (
    <ol className="divide-y divide-white/10">
      {options.map((option) => (
        <OptionRow
          key={option.key}
          option={option}
          pick={pick}
          parts={parts}
          scale={scale}
          paint={paint}
          open={opened === option.key}
          onOpen={onOpen}
        />
      ))}
    </ol>
  );
}
