import { type ReactNode, useEffect, useState } from "react";
import { type IEventBus } from "../../../services/EventBus";
import { ServiceContainer } from "../../../services/ServiceContainer";
import { type AllEvents, GameEventNames } from "../../../types/events";
import { isTurnRunning } from "../../../game/kickoff/kickoffTurn";
import type { PitchLighting } from "../../../game/presentation/matchStyle";
import { activeRules } from "../../../game/variants/activeMatch";
import { Chip } from "../componentWarehouse/HudKit";
import {
  driveEffectText,
  gameTypeLabel,
  spentActions,
  spentSummary,
  weatherSummary,
} from "./matchStripText";

function readStrip() {
  if (!ServiceContainer.isInitialized()) return null;
  const gs = ServiceContainer.getInstance().gameService;
  const state = gs.getState();
  const playing = isTurnRunning(state);
  const spent = playing ? spentSummary(spentActions(state.turn, activeRules().format.ballCount)) : null;
  return {
    weather: weatherSummary(state.weather),
    gameType: gameTypeLabel(state),
    teams: Object.keys(state.score).flatMap((id) => {
      const team = gs.getTeam(id);
      return team
        ? {
              id,
              name: team.name,
              spent: id === state.activeTeamId ? spent : null,
              effects: driveEffectText(state, team),
            }
        : [];
    }),
  };
}

export function WeatherNote() {
  const weather = readStrip()?.weather;
  if (!weather) return null;
  return (
    <p data-testid="weather-note" className="font-hud-body text-hud-sm text-hud-bone">
      {weather.title}
    </p>
  );
}

const FLAP = "flex min-w-0 -skew-x-12 items-center gap-2 px-3 py-1 phone:px-1.5";
const CLEAR_ICON = { day: "☀", night: "☾", indoor: "◆" };

export function MatchStrip({
  eventBus,
  lighting,
  children,
}: {
  eventBus: IEventBus;
  lighting: PitchLighting;

  children?: ReactNode;
}) {
  const [strip, setStrip] = useState(readStrip);
  useEffect(() => {
    const refresh = () => {
      setStrip(readStrip());
    };
    const events: (keyof AllEvents)[] = [
      GameEventNames.PhaseChanged,
      GameEventNames.TurnStarted,
      GameEventNames.KickoffTurnStarted,
      GameEventNames.KickoffTurnEnded,
      GameEventNames.TurnDataUpdated,
      GameEventNames.GameStateRestored,
      GameEventNames.UI_PitchWeather,
      GameEventNames.DriveEffectGranted,
      GameEventNames.DriveEffectExpired,
      GameEventNames.RerollUsed,
      GameEventNames.ActionResolved,
      GameEventNames.TeamUpdated,
    ];
    for (const event of events) {
      eventBus.on(event, refresh);
    }
    refresh();
    return () => {
      for (const event of events) {
        eventBus.off(event, refresh);
      }
    };
  }, [eventBus]);

  return (
    <div
      data-testid="match-strip"
      className="match-strip flex flex-col items-center font-hud-body text-xs leading-tight text-hud-bone"
    >
      <div
        data-testid="match-strip-bar"
        className="match-strip-bar grid w-full items-stretch"
      >
        <div className="flex min-w-0 justify-end">
          {strip && (
            <span
              data-testid="match-weather"
              title={strip.weather.title}
              className={FLAP}
            >
              <span className="flex h-[1.25em] skew-x-12 flex-wrap justify-end overflow-hidden whitespace-nowrap leading-[1.25em]">
                <span>
                  <span aria-hidden="true" className="mr-1 text-hud-gold">
                    {strip.weather.icon === "☀" ? CLEAR_ICON[lighting] : strip.weather.icon}
                  </span>
                  <span className="[@media(pointer:coarse)_and_(orientation:landscape)_and_(max-width:700px)]:hidden">
                    {strip.weather.word}
                  </span>
                </span>
                {strip.weather.effect && <span className="phone:hidden">: {strip.weather.effect}</span>}
              </span>
            </span>
          )}
        </div>
        {children}
        <div className="match-timing flex min-w-0 justify-start">
          <div
            id="match-strip-clock"
            data-testid="match-strip-clock"
            className="flex items-center px-2 pointer-events-auto whitespace-nowrap empty:hidden"
          />
          {strip?.gameType && (
            <span
              data-testid="match-game-type"
              title={strip.gameType}
              className="flex min-w-0 items-center px-1 font-bold uppercase text-hud-gold"
            >
              <span className="truncate">{strip.gameType}</span>
            </span>
          )}
        </div>
      </div>
      {strip?.teams.some((team) => team.spent || team.effects.length > 0) && (
        <div className="match-effects mt-1 grid w-full grid-cols-2 gap-2">
          {strip.teams.map((team, index) => (
            <div
              key={team.id}
              data-testid={`drive-effects-${team.id}`}
              aria-label={`${team.name} drive effects`}
              className={`flex min-w-0 flex-wrap content-start items-start gap-1 ${index === 0 ? "justify-start" : "justify-end"}`}
            >
              {team.spent && (
                <span data-testid="spent-actions" className="inline-flex">
                  <Chip className="!bg-hud-sunk/95 !normal-case !leading-tight text-left">
                    {team.spent}
                  </Chip>
                </span>
              )}
              {team.effects.map((effect) => (
                <Chip
                  key={effect}
                  tone="warn"
                  className="!bg-hud-sunk/95 !normal-case !leading-tight text-left"
                >
                  {effect}
                </Chip>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
