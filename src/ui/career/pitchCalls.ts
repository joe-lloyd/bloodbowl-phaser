import { adjacentTo } from "../../game/controllers/interaction/squares";
import { ballOf } from "../../game/rules/balls";
import type { IEventBus } from "../../services/EventBus";
import { scopeEventBus } from "../../services/scopedEventBus";
import { GameEventNames as E } from "../../types/events";
import { hasTackleZone, PlayerStatus, type Player } from "../../types/Player";
import type { Drive } from "./drives";
import { pitchLines as lines, type PitchLine } from "./pitchLines";
import { people } from "./story";
import { entry } from "./squad";

type Say = (line: PitchLine, custom?: string) => void;

function shirt(drive: Drive, actor: number) {
  if (drive.stop && actor !== 9 && actor !== 10) {
    const shirts: Partial<Record<number, number>> = { 5: 4, 7: 7, 8: 5, 13: 6, 14: 3 };
    return drive.teams[0].players.find(p => p.number === shirts[actor]);
  }
  return familiarShirt(drive, actor);
}

function familiarShirt(drive: Drive, actor: number) {
  switch (actor) {
    case 5:
    case 7: return drive.teams[0].players[3];
    case 8: return drive.teams[0].players[4];
    case 9: return drive.teams[drive.index === 0 ? 0 : 1].players[1];
    case 10: return drive.teams[1].players[0];
    case 13: return drive.teams[0].players[5];
    case 14: return drive.teams[0].players[0];
    default: return;
  }
}

export function pitchSpeaker(drive: Drive, line: PitchLine) {
  const actor = line[0];
  const player = shirt(drive, actor);
  if (!player || !standing(player) || player.playerName !== people[actor - 5]) return null;
  return player.id;
}

function standing(player: Player) {
  return player.status === PlayerStatus.ACTIVE && player.gridPosition !== undefined;
}

function requestBall(drive: Drive) {
  const [home, away] = drive.teams;
  const { state } = drive.opening;
  const kit = entry(home.players, 1);
  const carrier = home.players.find(p => ballOf(state, p) !== undefined);
  if (state.activeTeamId !== home.id || !carrier || carrier === kit) return;
  if (!standing(kit) || !standing(carrier) || state.turn.activatedPlayerIds.has(carrier.id)) return;
  const covered = away.players.some(p => hasTackleZone(p) && adjacentTo(p.gridPosition, kit.gridPosition));
  return covered ? lines.marked : lines.open;
}

function trial(events: IEventBus, drive: Drive, say: Say) {
  const kit = entry(drive.teams[0].players, 1);
  const checkWing = () => {
    if (requestBall(drive) === lines.open) say(lines.open);
  };
  events.on(E.ActionResolved, checkWing);
  events.on(E.PlayerSelected, checkWing);
  events.on(E.TurnStarted, checkWing);
  events.on(E.CatchSucceeded, ({ playerId }) => {
    if (playerId === kit.id) say(lines.caught);
  });
  events.on(E.PassAttempted, ({ finalPosition }) => {
    const at = kit.gridPosition;
    if (at?.x === finalPosition.x && at.y === finalPosition.y) say(lines.incoming);
  });
}

function onField(drive: Drive, number: number, name: string) {
  const player = entry(drive.teams[0].players, number - 1);
  return player.playerName === name && standing(player);
}

function returnDrive(drive: Drive) {
  if (drive.index === 4) return drive.choice && onField(drive, 6, "Minn") ? lines.minn : lines.reply;
  return drive.choice && onField(drive, 1, "Ash") ? lines.ash : lines.coach;
}

function opening(drive: Drive): PitchLine | undefined {
  if (drive.stop === "Brass") return [12, "Brass! Pass it to a teammate for once!"];
  if (drive.stop === "Wick") return lines.parcel;
  if (drive.stop === "Crown" && drive.index === 6) return [14, "No arrows. I know where to go."];
  if (drive.call) return onField(drive, 1, "Ash") ? [14, drive.call] : lines.coach;
  return familiarCall(drive);
}

function familiarCall(drive: Drive) {
  switch (drive.index) {
    case 0: return requestBall(drive);
    case 1: return drive.choice ? lines.nell : lines.pip;
    case 2: return onField(drive, 5, "Wick") ? lines.parcel : undefined;
    case 3: return lines.star;
    case 5: return lines.mirror;
    case 4:
    case 6: return returnDrive(drive);
    default: return;
  }
}

function reactions(events: IEventBus, drive: Drive, say: Say) {
  const [home, away] = drive.teams;
  events.on(E.BallPickup, ({ playerId, success }) => {
    if (drive.index !== 1 || !success) return;
    if (home.players.some(p => p.id === playerId)) say(lines.possession);
    else say(lines.pubLoss);
  });
  events.on(E.PlayerKnockedDown, ({ playerId }) => {
    if (drive.index === 2 && home.players.find(p => p.number === 5)?.id === playerId) say(lines.parcelHit);
    if (drive.index === 3 && away.players[0]?.id === playerId) say(lines.starDown);
  });
  events.on(E.CatchSucceeded, ({ playerId }) => {
    if ((drive.index === 5 || drive.index >= 16) && away.players[1]?.id === playerId) say(lines.rival);
  });
  events.on(E.Turnover, ({ teamId }) => {
    if (drive.index >= 4 && teamId === home.id) say(lines.turnover);
  });
  events.on(E.TurnStarted, ({ teamId, turnNumber }) => {
    if ((drive.index === 6 || drive.index === 18) && teamId === home.id && turnNumber === 6) say(lines.last);
  });
}

function afterPitchFade(ready: () => void) {
  let remaining = 750;
  let previous: number | undefined;
  let frame = requestAnimationFrame(step);
  function step(now: number) {
    if (previous !== undefined) remaining -= Math.min(50, now - previous);
    previous = now;
    if (remaining > 0) frame = requestAnimationFrame(step);
    else ready();
  }
  return () => { cancelAnimationFrame(frame); };
}

export function listenForCalls(bus: IEventBus, drive: Drive, show: Say) {
  const events = scopeEventBus(bus);
  const heard = new Set<PitchLine>();
  let cancelOpening: (() => void) | undefined;
  const say: Say = (line, custom) => {
    if (heard.has(line)) return;
    heard.add(line);
    show(line, custom);
  };
  const greet = () => {
    const line = opening(drive);
    const custom = drive.challenge?.call.trim();
    if (line && heard.size === 0) say(line, custom === "" ? undefined : custom);
  };
  events.once(E.UI_PitchReady, () => {
    cancelOpening = afterPitchFade(greet);
  });
  if (drive.index === 0 && !drive.stop) trial(events, drive, say);
  else reactions(events, drive, say);
  return () => {
    cancelOpening?.();
    events.dispose();
  };
}
