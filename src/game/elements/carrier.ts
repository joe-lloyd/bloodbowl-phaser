export interface HandOffset {
  x: number;
  y: number;
}

export interface Carrier {
  readonly x: number;
  readonly y: number;
  readonly depth: number;
  readonly active: boolean;
  readonly motion: Promise<void>;
  passGrip(): HandOffset | undefined;
  hand(rest: HandOffset): HandOffset;
}
