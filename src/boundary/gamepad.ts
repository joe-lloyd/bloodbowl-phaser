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
  readonly triggers: Stick;
}

const LEFT_TRIGGER = 6;
const RIGHT_TRIGGER = 7;

function readingOf(pad: Gamepad): PadReading {
  const axis = (index: number) => pad.axes[index] ?? 0;
  const trigger = (index: number) => pad.buttons[index]?.value ?? 0;
  return {
    slot: pad.index,
    id: pad.id,
    pressed: pad.buttons.map((button) => button.pressed),
    left: { x: axis(0), y: axis(1) },
    right: { x: axis(2), y: axis(3) },
    triggers: { x: trigger(LEFT_TRIGGER), y: trigger(RIGHT_TRIGGER) },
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
