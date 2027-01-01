import type { HeadlessCommand } from "../headless/protocol";
import type { PlayerPlacement, Scenario } from "../types/Scenario";
import { GamePhase, SubPhase } from "../types/GameState";
import { RosterName } from "../types/Team";

interface Play { scenario: Scenario; commands: HeadlessCommand[]; want: RegExp; seed: number }
const play = (id: string, home: RosterName, team1: PlayerPlacement[], team2: PlayerPlacement[], ball: { x: number; y: number } | undefined, commands: HeadlessCommand[], want: RegExp, seed: number): Play => ({
  commands, want, seed,
  scenario: { id, name: id, description: "", seed, setup: { team1Roster: home, team2Roster: RosterName.HUMAN, team1Placements: team1, team2Placements: team2, ...(ball && { ballPosition: ball }), activeTeam: "team1", phase: GamePhase.PLAY, subPhase: SubPhase.TURN_RECEIVING, teamRerolls: { team1: 3, team2: 3 } } },
});
export const TROLL = 0, DIVER = 1;
export const WORDS: Record<string, Play> = {
  doom: play("words-doom", RosterName.GOBLIN, [{ playerIndex: 0, x: 7, y: 5 }, { playerIndex: 1, x: 8, y: 5, hasBall: true }, { playerIndex: 2, x: 6, y: 7 }], [{ playerIndex: 0, x: 9, y: 2 }, { playerIndex: 1, x: 12, y: 8 }, { playerIndex: 2, x: 16, y: 5 }], undefined, [
    { type: "declare-action", playerId: "team1:0", action: "throwTeamMate" },
    { type: "throw-teammate", throwerId: "team1:0", teammateId: "team1:1", x: 12, y: 5, swoopFacing: "east" },
  ], /^Really Stupid[^|]*failure\|Really Stupid[^|]*success\|Always Hungry [2-6] none\|Throw Team-mate[^|]*\|Swoop.*Landing[^|]*failure.*Landing[^|]*success/, 1),
  bloodlust: play("words-bloodlust", RosterName.VAMPIRE, [{ playerIndex: 0, x: 8, y: 5 }, { playerIndex: 1, x: 7, y: 6 }], [{ playerIndex: 0, x: 12, y: 4 }, { playerIndex: 1, x: 12, y: 7 }], { x: 10, y: 5 }, [
    { type: "declare-action", playerId: "team1:0", action: "move" },
    { type: "move", playerId: "team1:0", path: [{ x: 9, y: 5 }, { x: 10, y: 5 }] },
  ], /^Bloodlust[^|]*failure\|Bloodlust[^|]*success\|Pickup[^|]*success$/, 1),
  pass: play("words-pass", RosterName.HUMAN, [{ playerIndex: 0, x: 7, y: 5, hasBall: true }, { playerIndex: 1, x: 12, y: 5 }], [{ playerIndex: 0, x: 15, y: 3 }, { playerIndex: 1, x: 15, y: 8 }], undefined, [
    { type: "declare-action", playerId: "team1:0", action: "pass" },
    { type: "pass", playerId: "team1:0", x: 12, y: 5 },
  ], /^Pass[^|]*failure\|Pass[^|]*success\|Catch[^|]*success$/, 1),
  block: play("words-block", RosterName.BLACK_ORC, [{ playerIndex: 0, x: 9, y: 5 }, { playerIndex: 1, x: 9, y: 6 }], [{ playerIndex: 0, x: 10, y: 5 }, { playerIndex: 1, x: 14, y: 8 }], { x: 16, y: 2 }, [
    { type: "declare-action", playerId: "team1:0", action: "block" },
    { type: "block", attackerId: "team1:0", defenderId: "team2:0" },
  ], /^Block Roll [^|]*pow,?[^|]*\|Armour[^|]*\|Injury[^|]*$/, 1),
};
