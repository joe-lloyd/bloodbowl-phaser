export interface Stick {
  readonly x: number;
  readonly y: number;
}

export interface PadReading {
  readonly slot: number;
  readonly id: string;
  readonly pressed: readonly boolean[];
  readonly left: Stick;
  readonly right: Stick;
}

function readingOf(pad: Gamepad): PadReading {
  const axis = (index: number) => pad.axes[index] ?? 0;
  return {
    slot: pad.index,
    id: pad.id,
    pressed: pad.buttons.map((button) => button.pressed),
    left: { x: axis(0), y: axis(1) },
    right: { x: axis(2), y: axis(3) },
  };
}

export function readPads(): PadReading[] {
  return [...navigator.getGamepads()].flatMap((pad) =>
    pad?.connected && pad.mapping === "standard" ? [readingOf(pad)] : []
  );
}

export function onPadConnected(listener: () => void): () => void {
  addEventListener("gamepadconnected", listener);
  return () => {
    removeEventListener("gamepadconnected", listener);
  };
}
