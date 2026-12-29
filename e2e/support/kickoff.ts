import type { GameApp } from "./pages/game";

export async function kickTheBall(app: GameApp, outcome: string): Promise<void> {
  await app.sandbox.open({ scenario: "kickoff-table-standard", seed: 2, outcome });
  await app.pitch.waitForCameraToSettle();
  await app.pitch.clickPlayer("team1:0");
  await app.pitch.clickSquare({ x: 14, y: 5 });
}
