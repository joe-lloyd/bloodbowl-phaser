import { useId } from "react";
import type { TeamEmblem } from "../../../types/Emblem";
import type { TeamColors } from "../../../types/Team";
import { CHARGE_SCALE, CHARGES, inkColor, PATTERNS, SHAPES } from "./emblemArt";

const LETTER_SIZES = [64, 64, 52, 40];

function Charge({ emblem, fill, maskId }: { emblem: TeamEmblem; fill: string; maskId: string }) {
  const { charge } = emblem;
  if (charge === "none") return null;
  if (charge === "letters") {
    return (
      <text x="50" y="52" textAnchor="middle" dominantBaseline="central" fontFamily="Anton, Impact, sans-serif" fontSize={LETTER_SIZES[emblem.letters.length] ?? 40} fill={fill}>
        {emblem.letters}
      </text>
    );
  }
  return (
    <>
      <mask id={maskId} maskUnits="userSpaceOnUse" x="-20" y="-20" width="140" height="140">
        {CHARGES[charge].map((part, index) => (
          <path
            key={index}
            d={part.d}
            fill={part.cut ? "black" : "white"}
            transform={part.rotate === undefined ? undefined : `rotate(${String(part.rotate)} 50 50)`}
          />
        ))}
      </mask>
      <rect x="-20" y="-20" width="140" height="140" fill={fill} mask={`url(#${maskId})`} />
    </>
  );
}

function Field({ emblem, colors }: { emblem: TeamEmblem; colors: TeamColors }) {
  const division = inkColor(emblem.division, colors);
  const { pattern } = emblem;
  return (
    <>
      <rect width="100" height="120" fill={inkColor(emblem.field, colors)} />
      {pattern === "bordure" ? (
        <path d={SHAPES[emblem.shape].d} fill="none" stroke={division} strokeWidth="26" />
      ) : (
        PATTERNS[pattern].map((d, index) => <path key={index} d={d} fill={division} />)
      )}
    </>
  );
}

export function EmblemSvg({ emblem, colors, height, label }: { emblem: TeamEmblem; colors: TeamColors; height: number; label?: string }) {
  const id = useId().replaceAll(/[^\w-]/g, "");
  const shape = SHAPES[emblem.shape];
  const scale = CHARGE_SCALE[emblem.size];
  const offset = `translate(${String(50 - 50 * scale)} ${String(shape.centre - 50 * scale)}) scale(${String(scale)})`;
  return (
    <svg
      viewBox="0 0 100 120"
      height={height}
      width={Math.round((height * 100) / 120)}
      className="mn-emblem"
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      <clipPath id={`${id}-clip`}>
        <path d={shape.d} />
      </clipPath>
      <g clipPath={`url(#${id}-clip)`}>
        <Field emblem={emblem} colors={colors} />
      </g>
      <path d={shape.d} fill="none" stroke={inkColor(emblem.trim, colors)} strokeWidth="5" strokeLinejoin="round" />
      <g transform={offset} style={{ filter: "drop-shadow(0 0 2px rgb(0 0 0 / 0.7))" }}>
        <Charge emblem={emblem} fill={inkColor(emblem.ink, colors)} maskId={`${id}-charge`} />
      </g>
    </svg>
  );
}
