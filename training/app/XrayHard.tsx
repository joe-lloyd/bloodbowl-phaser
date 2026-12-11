import { useState } from "react";
import { cx } from "../../src/ui/components/componentWarehouse/hudTone";
import { Button } from "../../src/ui/components/common/NativeControls";
import type { HardOption } from "../boundary/schemas";
import { type Paint, withSign } from "./xrayPaint";

const PARTS = 8;

function Spread({
  option,
  low,
  high,
}: {
  option: HardOption;
  low: number;
  high: number;
}) {
  const at = (v: number) => `${String(((v - low) / (high - low)) * 100)}%`;
  return (
    <span className="relative block h-4 w-full" aria-hidden>
      <span
        className="absolute inset-y-0 w-px bg-hud-mute"
        style={{ left: at(0) }}
      />
      {option.scores.map((score, i) => (
        <span
          key={i}
          className="absolute top-1.5 h-1.5 w-1.5 rounded-full bg-hud-dim/70"
          style={{ left: at(score) }}
        />
      ))}
      <span
        className="absolute inset-y-0 w-1 rounded-sm bg-hud-gold"
        style={{ left: at(option.mean) }}
      />
    </span>
  );
}

function Parts({
  option,
  features,
}: {
  option: HardOption;
  features: Readonly<Record<string, string>>;
}) {
  const parts = Object.entries(option.parts)
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
    .slice(0, PARTS);
  const most = Math.max(0.01, ...parts.map(([, v]) => Math.abs(v)));
  return (
    <div className="mt-2 grid grid-cols-[11rem_minmax(0,1fr)_3.5rem] items-center gap-x-3 gap-y-1 text-hud-sm">
      {parts.map(([name, value]) => (
        <span key={name} className="contents">
          <span className="truncate text-hud-dim">
            {features[name] ?? name}
          </span>
          <span className="relative h-2.5">
            <span
              className="absolute inset-y-0 rounded-sm"
              style={
                value > 0
                  ? {
                      left: "50%",
                      width: `${String((value / most) * 50)}%`,
                      background: "#4fb35c",
                    }
                  : {
                      right: "50%",
                      width: `${String((-value / most) * 50)}%`,
                      background: "#e0453a",
                    }
              }
            />
            <span className="absolute -inset-y-0.5 left-1/2 w-px bg-hud-mute" />
          </span>
          <span className="text-right">{withSign(value, 2)}</span>
        </span>
      ))}
      <span className="col-span-3 text-hud-xs text-hud-mute">
        Score parts from the {option.cut} of {option.scores.length} samples that
        reached the end of the turn
      </span>
    </div>
  );
}

interface HardProps {
  hard: readonly HardOption[];
  features: Readonly<Record<string, string>>;
  paint: Paint;
}

export function XrayHard({ hard, features, paint }: HardProps) {
  const [opened, setOpened] = useState(0);
  const best = Math.max(...hard.map((h) => h.mean));
  const scores = hard.flatMap((h) => h.scores);
  const low = Math.min(0, ...scores) - 0.05;
  const high = Math.max(0, ...scores) + 0.05;
  return (
    <ol className="divide-y divide-white/10">
      {hard.map((option, i) => (
        <li key={`${option.key}-${String(i)}`} className="py-2">
          <Button
            type="button"
            className="grid w-full grid-cols-[minmax(0,1fr)_9rem_3.5rem] items-center gap-3 text-left"
            aria-expanded={opened === i}
            onClick={() => {
              setOpened(i);
            }}
          >
            <span
              className={cx(
                "font-hud-label text-hud-base font-bold",
                option.mean === best && "text-hud-gold"
              )}
            >
              {paint.name(option.key)}
              {option.to && (
                <span className="font-normal text-hud-mute">
                  {" "}
                  to {option.to.x},{option.to.y}
                </span>
              )}
            </span>
            <Spread option={option} low={low} high={high} />
            <span className="text-right font-hud-label text-hud-lg font-bold">
              {withSign(option.mean, 2)}
            </span>
          </Button>
          {opened === i && <Parts option={option} features={features} />}
        </li>
      ))}
    </ol>
  );
}
