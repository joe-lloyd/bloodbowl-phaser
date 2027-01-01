import { loadRustModule } from "../../boundary/rustHost";
import { MatchRegistry } from "../../services/MatchServices";

const SIZES: Record<string, number> = { now: 1, fours: 4, teams: 7, all: 14, pitch: 14 };
export const riotMode = new URLSearchParams(globalThis.location?.search ?? "").get("riot") ?? "now";
export const riotSize = SIZES[riotMode] ?? 1;
export const isRiot = (type?: string) => riotSize > 1 && (type ?? "").startsWith("Riot!");
export const readyRiot = async () => {
  const { Host } = await loadRustModule();
  (Host as unknown as { riotBatch(n: number): void }).riotBatch(riotSize);
};
export const rioterOf = (type: string) => /D6 for (.*), a 6/.exec(type)?.[1] ?? "";
export function rioterSpot(name: string, teamId: string) {
  const team = MatchRegistry.getInstance().gameService.getTeam(teamId);
  return team?.players.find((p) => p.playerName === name && p.gridPosition)?.gridPosition ?? null;
}
let framed = -1e9;
export async function frameRiot(type?: string) {
  if (!(type ?? "").startsWith("Riot!") || performance.now() - framed < 60000) return;
  framed = performance.now();
  const { gameService } = MatchRegistry.getInstance();
  const spots = gameService.getTeams().flatMap((t) => t.players.flatMap((p) => (p.gridPosition ? [p.gridPosition.x, p.gridPosition.y] : [])));
  globalThis.__rustMatch?.host.framePlay(Int32Array.from(spots));
  await new Promise((r) => setTimeout(r, 550));
}
