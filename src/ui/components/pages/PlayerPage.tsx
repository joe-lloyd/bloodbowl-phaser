import { useLayoutEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { loadTeams } from "../../../game/managers/TeamManager";
import { appearanceOf } from "../../../game/names/playerIdentity";
import {
  canAdvance,
  mustAdvance,
  nextAdvancementCosts,
} from "../../../game/progression/progression";
import { RNGService } from "../../../services/rng/RNGService";
import { EMPTY_CAREER_STATS, type Player } from "../../../types/Player";
import type { Team } from "../../../types/Team";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { PlayerPortrait } from "../common/PlayerPortrait";
import { Chip, EmptyState, HudButton, Notice, PageShell, Panel, Section, Stat } from "../componentWarehouse/HudKit";
import { SKILL_DEFINITIONS } from "../../../types/Skills";
import { PlayerValue } from "../TeamBuilder/rosterParts";
import { PlayerDevelopment } from "../hud/PlayerDevelopment";
import { LibraryHeader } from "../menu/TeamCard";
import { TeamSaveFieldset } from "../shared/TeamSaveFieldset";
import { rosterLabel } from "../TeamBuilder/rosterLabel";
import { skillOrigins } from "../TeamBuilder/rosterValues";
import { statValues } from "../TeamBuilder/statHeaders";
import { PlayerLookControls, PlayerNameEditor } from "./PlayerIdentity";
import "./player.css";

const STATS = ["MA", "ST", "AG", "PA", "AV"] as const;
const LABELS = { MA: "Movement", ST: "Strength", AG: "Agility", PA: "Passing", AV: "Armour" };

interface PlayerProps {
  player: Player;
  team: Team;
  onSaved: () => void;
}

export function PlayerPage() {
  const navigate = useNavigate();
  const { search } = useLocation();
  const { teamId, playerId } = useParams();
  const [, refresh] = useState(0);
  const team = loadTeams().find((candidate) => candidate.id === teamId);
  const player = team?.players.find((candidate) => candidate.id === playerId);
  const base = team?.club ? "/clubs" : "/build-team";
  const back = () => { void navigate(team ? `${base}/${team.id}${search}` : base); };

  if (!team || !player) {
    return (
      <PageShell width="narrow" className="flex flex-col justify-center">
        <EmptyState
          title="Player not found"
          titleAs="h2"
          action={<HudButton onClick={back}>{team ? "Back to the team" : "Back to Teams"}</HudButton>}
        />
      </PageShell>
    );
  }
  const players = [...team.players].sort((a, b) => a.number - b.number);
  const position = players.indexOf(player);
  const step = (direction: number) => {
    const next = players[(position + direction + players.length) % players.length];
    if (next) void navigate(`/build-team/${team.id}/player/${next.id}${search}`, { replace: true });
  };
  return (
    <PageShell className="mn-player">
      <LibraryHeader
        title={rosterLabel(player).numbered}
        back={{ label: `Back to ${team.name}`, onClick: back }}
      >
        {players.length > 1 && (
          <div className="flex gap-2">
            <HudButton aria-label="Previous player" onClick={() => { step(-1); }}>‹</HudButton>
            <HudButton aria-label="Next player" onClick={() => { step(1); }}>›</HudButton>
          </div>
        )}
      </LibraryHeader>
      <PlayerSheet key={player.id} team={team} player={player} onSaved={() => { refresh((n) => n + 1); }} />
    </PageShell>
  );
}

function PlayerSheet(props: PlayerProps) {
  return (
    <TeamSaveFieldset>
      <div className="mn-player-grid">
        <div className="mn-player-column">
          <PlayerCard {...props} />
          <Career {...props} />
          <Section title="Kit">
            <PlayerLookControls {...props} />
          </Section>
        </div>
        <div className="mn-player-column">
          <Development {...props} />
          <Profile player={props.player} />
        </div>
      </div>
    </TeamSaveFieldset>
  );
}

function PlayerCard({ player, team, onSaved }: PlayerProps) {
  const [renaming, setRenaming] = useState(false);
  const compact = useMediaQuery("(max-width: 700px), (max-height: 520px)");
  return (
    <Panel className="mn-player-card" data-testid="player-sprite">
      <div className="mn-portrait">
        <span aria-hidden>{String(player.number).padStart(2, "0")}</span>
        <PlayerPortrait
          rosterName={team.rosterName}
          positionName={player.positionName}
          colors={team.colors}
          appearance={appearanceOf(player, team.rosterName)}
          size={compact ? 110 : 156}
          wholePixels
        />
      </div>
      <div className="mn-player-meta">
        <strong>Level {player.level}</strong>
        <span className="text-hud-gold"><PlayerValue player={player} team={team} /></span>
        <HudButton size="sm" aria-expanded={renaming} onClick={() => { setRenaming(!renaming); }}>
          {renaming ? "Cancel" : "Rename"}
        </HudButton>
        <strong>{player.spp} SPP</strong>
      </div>
      {rosterLabel(player).name !== player.positionName && <p>{player.positionName}</p>}
      <Attributes player={player} />
      {renaming && (
        <PlayerNameEditor player={player} team={team} onSaved={() => {
          onSaved();
          setRenaming(false);
        }} />
      )}
    </Panel>
  );
}

function Attributes({ player }: { player: Player }) {
  const stats = statValues(player.stats);
  const changed = STATS.filter((key) => player.stats[key] !== player.baseStats[key]);
  return (
    <>
      <dl className="mn-attributes">
        {STATS.map((key, index) => (
          <div key={key}>
            <dt>{key === "MA" ? "Move" : LABELS[key]}</dt>
            <dd className={changed.includes(key) ? "text-hud-gold" : ""}>{stats[index]}</dd>
          </div>
        ))}
      </dl>
      {changed.map((key) => (
        <p key={key}>
          {LABELS[key]} · Base {player.baseStats[key]}
          {player.characteristicAdvances?.[key] ? ` · Advances +${String(player.characteristicAdvances[key])}` : null}
        </p>
      ))}
    </>
  );
}

function Profile({ player }: { player: Player }) {
  const { learned, starting, gained } = skillOrigins(player);
  return (
    <Section title="Skills">
      <div className="mn-player-profile">
        {[...starting, ...gained].map(({ type, parameter }, index) => {
          const entry = learned.find((advancement) => advancement.name === type);
          return (
            <div key={index}>
              <strong className={entry ? "text-hud-good" : ""}>
                {entry && "+ "}{type}{parameter != null && ` (${String(parameter)})`}
              </strong>
              {entry && <span> · {entry.type.replace("-", " ")} · {entry.sppCost} SPP{entry.elite && " · Elite"}</span>}
              <p>{SKILL_DEFINITIONS[type].description}</p>
            </div>
          );
        })}
        {player.skills.length === 0 && <p>None</p>}
        {player.injuries.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {player.injuries.map((injury, index) => <Chip key={index} tone="bad">{injury}</Chip>)}
          </div>
        )}
      </div>
    </Section>
  );
}

function Development({ player, team, onSaved }: PlayerProps) {
  const [rng] = useState(() => new RNGService(Date.now()));
  const [notice, setNotice] = useState("");
  const costs = nextAdvancementCosts(player);
  const section = useRef<HTMLElement>(null);
  const rolled = Boolean(player.pendingAdvancementRoll);
  useLayoutEffect(() => {
    if (rolled) section.current?.scrollIntoView({ block: "start" });
  }, [rolled]);
  return (
    <section ref={section} className="mn-advance" aria-label="Development">
      <Section title="Development">
        {notice && <Notice tone="info" role="status">{notice}</Notice>}
        {mustAdvance(player) && !rolled && <p className="mb-2 text-hud-gold">Advance before the next match.</p>}
        {costs && !canAdvance(player) && !rolled ? (
          <p>{costs.randomPrimary - player.spp} more SPP to roll a primary skill.</p>
        ) : (
          <PlayerDevelopment
            player={player}
            team={team}
            rngService={rng}
            onSaved={() => {
              setNotice("");
              onSaved();
            }}
            onNotice={setNotice}
          />
        )}
      </Section>
    </section>
  );
}

function Career({ player, team }: PlayerProps) {
  const stats = player.careerStats ?? EMPTY_CAREER_STATS;
  return (
    <Section title="Career" className="mn-player-career">
      <div className="grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(106px,1fr))]">
        <Stat label="Matches" value={stats.matches} />
        <Stat label="Touchdowns" value={stats.touchdowns} />
        <Stat label="Completions" value={stats.completions} />
        <Stat label="Interceptions" value={stats.interceptions} />
        <Stat label="Casualties" value={stats.casualties} />
        <Stat label="Kills" value={stats.kills} />
        <Stat label="MVPs" value={stats.mvps} />
        <Stat label="SPP earned" value={stats.sppEarned} />
      </div>
      {team.seedMetadata && <p>Development seed data</p>}
    </Section>
  );
}
