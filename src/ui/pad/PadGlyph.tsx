import { HOLD_MS } from "./padInput";
import { type PadFamily, usePad } from "./padStore";
import "./pad.css";

export type GlyphName =
  | "a" | "b" | "x" | "y" | "lb" | "rb" | "lt" | "rt" | "menu" | "view" | "r3";

const LABELS: Record<PadFamily, Record<GlyphName, string>> = {
  xbox: {
    a: "A", b: "B", x: "X", y: "Y", lb: "LB", rb: "RB", lt: "LT", rt: "RT",
    menu: "☰", view: "View", r3: "RS",
  },
  playstation: {
    a: "✕", b: "○", x: "□", y: "△", lb: "L1", rb: "R1", lt: "L2", rt: "R2",
    menu: "Options", view: "Create", r3: "R3",
  },
  nintendo: {
    a: "B", b: "A", x: "Y", y: "X", lb: "L", rb: "R", lt: "ZL", rt: "ZR",
    menu: "+", view: "−", r3: "RS",
  },
};

const TONES: Record<PadFamily, Partial<Record<GlyphName, string>>> = {
  xbox: { a: "green", b: "red", x: "blue", y: "yellow" },
  playstation: { a: "blue", b: "red", x: "pink", y: "green" },
  nintendo: {},
};

export function PadGlyph({ name }: { name: GlyphName }) {
  const { family } = usePad();
  return (
    <span className="pad-glyph" data-tone={TONES[family][name]}>
      {LABELS[family][name]}
    </span>
  );
}

export function PadBumpers() {
  const { awake } = usePad();
  if (!awake) return null;
  return (
    <span className="flex gap-1">
      <PadGlyph name="lb" />
      <PadGlyph name="rb" />
    </span>
  );
}

export function PadHold() {
  const { awake } = usePad();
  if (!awake) return null;
  return (
    <>
      <span
        aria-hidden="true"
        className="pad-hold-fill"
        style={{ transitionDuration: `${String(HOLD_MS)}ms` }}
      />
      <span className="relative inline-flex items-center gap-1 text-hud-sm">
        Hold <PadGlyph name="x" />
      </span>
    </>
  );
}
