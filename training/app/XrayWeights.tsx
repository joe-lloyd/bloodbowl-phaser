import { Input } from "../../src/ui/components/common/NativeControls";
import type { WeightName, XrayWeight } from "../boundary/schemas";
import type { Paint } from "./xrayPaint";
import { formatNumber } from "./text";

const STEPS = 1000;

interface Point {
  at: number;
  pick: string;
}

interface Flip {
  at: number;
  below: string;
  above: string;
}

function scaleOf([low, high]: readonly [number, number]) {
  return low > 0
    ? {
        value: (t: number) => low * (high / low) ** t,
        t: (v: number) => Math.log(v / low) / Math.log(high / low),
      }
    : {
        value: (t: number) => low + (high - low) * t,
        t: (v: number) => (v - low) / (high - low),
      };
}

const shown = (value: number) => formatNumber(Number(value.toPrecision(3)));

function nearestFlip(strip: readonly Point[], value: number): Flip | undefined {
  const flips: Flip[] = [];
  for (const [i, right] of strip.entries()) {
    const left = strip[i - 1];
    if (left && left.pick !== right.pick)
      flips.push({
        at: (left.at + right.at) / 2,
        below: left.pick,
        above: right.pick,
      });
  }
  return flips.sort(
    (a, b) => Math.abs(a.at - value) - Math.abs(b.at - value)
  )[0];
}

function Strip({
  strip,
  weight,
  value,
  paint,
}: {
  strip: readonly Point[];
  weight: XrayWeight;
  value: number;
  paint: Paint;
}) {
  const scale = scaleOf(weight.bounds);
  const ts = strip.map((p) => Math.min(1, Math.max(0, scale.t(p.at))));
  const edge = (i: number, end: number) =>
    i < 0 || i >= ts.length - 1
      ? end
      : ((ts[i] ?? end) + (ts[i + 1] ?? end)) / 2;
  return (
    <span
      className="relative mt-1 block h-2 w-full rounded-sm bg-black/40"
      aria-hidden
    >
      {strip.map((p, i) => {
        const from = edge(i - 1, 0);
        const to = edge(i, 1);
        return (
          <span
            key={`${String(p.at)}-${p.pick}`}
            className="absolute inset-y-0"
            style={{
              left: `${String(from * 100)}%`,
              width: `${String((to - from) * 100)}%`,
              background: paint.option(p.pick),
            }}
          />
        );
      })}
      <span
        className="absolute -inset-y-1 w-1 rounded-sm border border-black bg-hud-bone"
        style={{ left: `calc(${String(scale.t(value) * 100)}% - 2px)` }}
      />
    </span>
  );
}

function FlipNote({
  flip,
  value,
  paint,
}: {
  flip: Flip | undefined;
  value: number;
  paint: Paint;
}) {
  if (!flip)
    return (
      <span className="text-hud-mute">
        The pick holds across the tuning range
      </span>
    );
  const rising = value < flip.at;
  const next = rising ? flip.above : flip.below;
  return (
    <>
      <span style={{ color: paint.option(next) }}>{paint.name(next)}</span>{" "}
      takes the pick {rising ? "above" : "below"} {shown(flip.at)}
    </>
  );
}

interface RowProps {
  weight: XrayWeight;
  value: number;
  strip: readonly Point[];
  fresh: boolean;
  paint: Paint;
  onChange: (name: WeightName, value: number) => void;
}

function WeightRow({ weight, value, strip, fresh, paint, onChange }: RowProps) {
  const scale = scaleOf(weight.bounds);
  return (
    <div className="py-2" data-weight={weight.name}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-hud-label text-hud-base font-bold">
          {weight.label}
        </span>
        <span
          className={
            value === weight.value
              ? "font-hud-label text-hud-lg font-bold"
              : "font-hud-label text-hud-lg font-bold text-hud-gold"
          }
        >
          {shown(value)}
        </span>
      </div>
      <Input
        type="range"
        className="w-full accent-hud-gold"
        aria-label={weight.label}
        min={0}
        max={STEPS}
        value={Math.round(scale.t(value) * STEPS)}
        onChange={(event) => {
          onChange(
            weight.name,
            scale.value(Number(event.target.value) / STEPS)
          );
        }}
      />
      <div
        className={fresh ? undefined : "opacity-30"}
        title={
          fresh
            ? undefined
            : "Drawn with every other weight at its shipped value"
        }
      >
        <Strip strip={strip} weight={weight} value={value} paint={paint} />
        <p className="mt-1 text-hud-xs text-hud-dim">
          <FlipNote
            flip={nearestFlip(strip, value)}
            value={value}
            paint={paint}
          />
        </p>
      </div>
    </div>
  );
}

interface WeightsProps {
  weights: readonly XrayWeight[];
  strips: Partial<Record<WeightName, Point[]>>;
  overrides: Partial<Record<WeightName, number>>;
  paint: Paint;
  onChange: (name: WeightName, value: number) => void;
}

export function XrayWeights({
  weights,
  strips,
  overrides,
  paint,
  onChange,
}: WeightsProps) {
  const moved = Object.keys(overrides);
  const rows: { weight: XrayWeight; strip: Point[]; flips: number }[] = [];
  for (const weight of weights) {
    const strip = strips[weight.name];
    if (strip)
      rows.push({
        weight,
        strip,
        flips: nearestFlip(strip, weight.value) ? 0 : 1,
      });
  }
  return (
    <div className="grid gap-x-6 sm:grid-cols-2">
      {rows
        .sort((a, b) => a.flips - b.flips)
        .map(({ weight, strip }) => (
          <WeightRow
            key={weight.name}
            weight={weight}
            value={overrides[weight.name] ?? weight.value}
            strip={strip}
            fresh={moved.every((name) => name === weight.name)}
            paint={paint}
            onChange={onChange}
          />
        ))}
    </div>
  );
}
