import offsets from "./skullbackGrip.json";

const sockets: Readonly<Record<string, readonly number[]>> = offsets;

export function skullbackGrip(frame: string) {
  const split = frame.lastIndexOf("/");
  const samples = sockets[frame.slice(0, split)];
  const index = Number(frame.slice(split + 1)) * 2;
  const x = samples?.[index];
  const y = samples?.[index + 1];
  return x === undefined || y === undefined ? undefined : { x, y };
}
