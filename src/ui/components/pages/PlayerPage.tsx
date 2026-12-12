import { useId, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { loadTeams } from "../../../game/managers/TeamManager";
import { appearanceOf } from "../../../game/names/playerIdentity";
import {
  canAdvance,
  mustAdvance,
  nextAdvancementCosts,
} from "../../../game/progression/progression";
import { RNGService } from "../../../services/rng/RNGService";
import type { Player } from "../../../types/Player";
import type { Team } from "../../../types/Team";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { PlayerPortrait } from "../common/PlayerPortrait";
import { Chip, EmptyState, HudButton, HudTabs, Notice, PageShell, Panel, Section, Stat } from "../componentWarehouse/HudKit";
import { hudTabId } from "../componentWarehouse/HudPanel";
import { PlayerDevelopment } from "../hud/PlayerDevelopment";
import { LibraryHeader } from "../menu/TeamCard";
import { TeamSaveFieldset } from "../shared/TeamSaveFieldset";
import { rosterLabel } from "../TeamBuilder/rosterLabel";
import { statValues } from "../TeamBuilder/statHeaders";
import { PlayerLookControls, PlayerNameEditor } from "./PlayerIdentity";
import "./player.css";

const TABS = ["Profile", "Kit", "Development", "Career"] as const;
type Tab = (typeof TABS)[number];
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
  return (
    <PageShell className="mn-player">
      <LibraryHeader title={rosterLabel(player).numbered}>
        <HudButton onClick={back}>
          <span className="sr-only">Back to Manage Team </span>
          <span aria-hidden>←</span> {team.name}
        </HudButton>
      </LibraryHeader>
      <PlayerSheet key={player.id} team={team} player={player} onSaved={() => { refresh((n) => n + 1); }} />
    </PageShell>
  );
}

function PlayerSheet(props: PlayerProps) {
  const { player } = props;
  const id = useId();
  const [tab, setTab] = useState<Tab>(player.pendingAdvancementRoll || mustAdvance(player) ? "Development" : "Profile");
  return (
    <>
      <HudTabs<Tab>
        label="Player"
        idBase={id}
        tabs={TABS.map((label) => ({ id: label, label }))}
        value={tab}
        onChange={setTab}
      />
      <TeamSaveFieldset>
        <div className="mn-player-grid" data-tab={tab}>
          <PlayerCard {...props} />
          <div className="min-w-0" id={id + "-panel"} role="tabpanel" aria-labelledby={hudTabId(id, tab)}>
            {tab === "Profile" && <Profile player={player} />}
            {tab === "Kit" && (
              <Section title="Kit">
                <PlayerLookControls {...props} />
              </Section>
            )}
            <div hidden={tab !== "Development"}>
              <Development {...props} />
            </div>
            {tab === "Career" && <Career {...props} />}
          </div>
        </div>
      </TeamSaveFieldset>
    </>
  );
}

function PlayerCard({ player, team, onSaved }: PlayerProps) {
  const [renaming, setRenaming] = useState(false);
  const phone = useMediaQuery("(max-width: 700px)");
  const short = useMediaQuery("(max-height: 520px)");
  const size = phone ? 168 : 240;
  return (
    <Panel className="mn-player-card" data-testid="player-sprite">
      <div className="mn-portrait">
        <span aria-hidden>{String(player.number).padStart(2, "0")}</span>
        <PlayerPortrait
          rosterName={team.rosterName}
          positionName={player.positionName}
          colors={team.colors}
          appearance={appearanceOf(player, team.rosterName)}
          size={short ? 124 : size}
          wholePixels
        />
      </div>
      <div className="mn-player-meta">
        <strong>Level {player.level}</strong>
        <HudButton size="sm" aria-expanded={renaming} onClick={() => { setRenaming(!renaming); }}>
          {renaming ? "Cancel" : "Rename"}
        </HudButton>
        <strong>{player.spp} SPP</strong>
      </div>
      {rosterLabel(player).name !== player.positionName && <p>{player.positionName}</p>}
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

function profileProgress(player: Player) {
  const costs = nextAdvancementCosts(player);
  if (!costs) return "This player has reached Legend.";
  if (player.pendingAdvancementRoll) return "Choose a saved result in Development.";
  if (mustAdvance(player)) return "Advance this player before the next match.";
  if (canAdvance(player)) return "You can spend points in Development.";
  return `${String(costs.randomPrimary - player.spp)} more SPP to roll a random primary skill.`;
}

function Profile({ player }: { player: Player }) {
  const learned = (player.advancements ?? []).filter((entry) => entry.type !== "characteristic");
  const starting = player.skills.filter((skill) => learned.every((entry) => entry.name !== skill.type));
  const gained = player.skills.filter((skill) => !starting.includes(skill));
  return (
    <div className="grid gap-3">
      <Panel className="mn-player-profile">
        <Attributes player={player} />
        <div>
          <strong>Starting skills</strong>
          <p>{starting.map((skill) => skill.type).join(" · ") || "None"}</p>
        </div>
        <div>
          <strong>Learned skills</strong>
          {gained.length === 0 && <p>None</p>}
          {gained.map(({ type }) => {
            const entry = learned.find((advancement) => advancement.name === type);
            return (
              <p key={type}>
                {type}
                {entry && <span> · {entry.type.replace("-", " ")} · {entry.sppCost} SPP{entry.elite && " · Elite"}</span>}
              </p>
            );
          })}
        </div>
        <div className="flex flex-wrap gap-2">
          {player.injuries.length === 0 && <p>No permanent injuries.</p>}
          {player.injuries.map((injury, index) => <Chip key={index} tone="bad">{injury}</Chip>)}
        </div>
      </Panel>
      <Notice tone={mustAdvance(player) ? "warn" : "good"}>{profileProgress(player)}</Notice>
    </div>
  );
}

function Development({ player, team, onSaved }: PlayerProps) {
  const [rng] = useState(() => new RNGService(Date.now()));
  const [notice, setNotice] = useState("");
  return (
    <Panel className="mn-advance">
      {notice && <Notice tone="info" role="status">{notice}</Notice>}
      {mustAdvance(player) && !player.pendingAdvancementRoll && <p className="mb-2 text-hud-gold">Advance before the next match.</p>}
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
    </Panel>
  );
}

function Career({ player, team }: PlayerProps) {
  const stats = player.careerStats;
  return (
    <Section title="SPP & career statistics">
      {stats ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Stat label="Matches" value={stats.matches} />
          <Stat label="Completions" value={stats.completions} />
          <Stat label="Interceptions" value={stats.interceptions} />
          <Stat label="Casualties" value={stats.casualties} />
          <Stat label="Touchdowns" value={stats.touchdowns} />
          <Stat label="MVPs" value={stats.mvps} />
        </div>
      ) : <p>No recorded matches.</p>}
      <p className="mt-3 text-hud-dim">
        {player.playerKind ?? "Roster"} player{team.seedMetadata && " · Development seed data"}
      </p>
    </Section>
  );
}
