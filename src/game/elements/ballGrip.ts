import skullback from "./skullbackGrip.json";
import treemenSpite from "./treemenSpiteGrip.json";
import treemenTreeman from "./treemenTreemanGrip.json";

type Sockets = Readonly<Record<string, readonly number[]>>;

const GRIPS: Readonly<Record<string, Sockets>> = {
  skullback_spider: skullback,
  treemen_spite: treemenSpite,
  treemen_treeman: treemenTreeman,
};

export function ballGrip(model: string, frame: string) {
  const sockets = GRIPS[model];
  if (!sockets) return undefined;
  const split = frame.lastIndexOf("/");
  const samples = sockets[frame.slice(0, split)];
  const index = Number(frame.slice(split + 1)) * 2;
  const x = samples?.[index];
  const y = samples?.[index + 1];
  return x === undefined || y === undefined ? undefined : { x, y };
}
