const box = globalThis as unknown as { __probeFloor?: number };
export const floor = (): number => box.__probeFloor ?? 0;
export const setFloor = (value: number): void => {
  box.__probeFloor = value;
};
