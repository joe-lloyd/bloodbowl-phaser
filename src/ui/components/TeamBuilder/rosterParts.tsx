import type { KeyboardEvent, PointerEvent } from "react";
import { slideByKey, startSlide, type SlideTarget } from "./slideDrag";

export function DragGrip({ name, target }: { name: string; target: SlideTarget }) {
  return (
    <button
      type="button"
      data-slide-grip
      data-testid="drag-handle"
      aria-label={`Move ${name}: drag, or use the arrow keys`}
      title="Drag to reorder"
      className="grid h-11 w-10 cursor-grab touch-none place-items-center rounded-hud text-hud-mute transition-colors hover:bg-hud-gold/10 hover:text-hud-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hud-gold active:cursor-grabbing"
      onPointerDown={(event: PointerEvent<HTMLElement>) => {
        startSlide(event, target);
      }}
      onKeyDown={(event: KeyboardEvent<HTMLElement>) => {
        slideByKey(event, target);
      }}
    >
      <svg width="14" height="20" viewBox="0 0 14 20" fill="currentColor" aria-hidden>
        {[4, 10, 16].map((cy) => (
          <g key={cy}>
            <circle cx="4" cy={cy} r="1.8" />
            <circle cx="10" cy={cy} r="1.8" />
          </g>
        ))}
      </svg>
    </button>
  );
}
