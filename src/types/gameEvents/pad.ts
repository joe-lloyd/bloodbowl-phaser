export interface PadHeading {
  readonly x: -1 | 0 | 1;
  readonly y: -1 | 0 | 1;
}

export type PadBoardCommand =
  | { kind: "step"; heading: PadHeading }
  | { kind: "press" }
  | { kind: "back" }
  | { kind: "sideline" }
  | { kind: "whole-pitch" }
  | { kind: "sleep" }
  | { kind: "player"; by: 1 | -1 }
  | { kind: "look"; x: number; y: number }
  | { kind: "zoom"; factor: number };
