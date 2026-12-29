import { type GlyphName, PadGlyph } from "./PadGlyph";
import { type PadPlace, usePad } from "./padStore";

type Hint = readonly [does: string, ...buttons: GlyphName[]];

const HINTS: Record<PadPlace, readonly Hint[]> = {
  pitch: [
    ["Select", "a"], ["Back", "b"], ["Sidelines", "y"], ["Zoom", "lt", "rt"], ["Menu", "menu"],
  ],
  commands: [["Choose", "a"], ["Back to the pitch", "b"], ["Previous, next", "lb", "rb"]],
  menu: [["Choose", "a"], ["Back", "b"], ["Previous, next", "lb", "rb"]],
};

export function PadHints() {
  const { awake, place, commands } = usePad();
  if (!awake) return null;
  const bumpers: Hint = [commands ? "Actions" : "Players", "lb", "rb"];
  const hints = place === "pitch" ? [bumpers, ...HINTS.pitch] : HINTS[place];
  return (
    <div
      data-testid="pad-hints"
      data-hud-frame="bottom"
      className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center"
    >
      <div className="pad-hints">
        {hints.map(([does, ...buttons]) => (
          <span key={does}>
            {buttons.map((button) => (
              <PadGlyph key={button} name={button} />
            ))}
            {does}
          </span>
        ))}
      </div>
    </div>
  );
}
