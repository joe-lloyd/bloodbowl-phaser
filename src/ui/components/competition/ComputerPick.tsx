import type { ComputerTeamTemplate } from "../../../data/computerTeamCatalogue";
import { HudButton, Notice } from "../componentWarehouse/HudKit";

export function ComputerPick({ seed, team, templates, rosters, onChange, onRemove }: {
  seed: number;
  team: ComputerTeamTemplate;
  templates: readonly ComputerTeamTemplate[];
  rosters: readonly string[];
  onChange: (team: ComputerTeamTemplate) => void;
  onRemove: () => void;
}) {
  const builds = templates.filter((template) => template.rosterName === team.rosterName);
  const legal = builds.some((template) => template.id === team.id);
  return (
    <li className="mn-setup-computer">
      <span><strong className="hud-label text-hud-gold">Seed {seed}</strong> {team.name}</span>
      <HudButton variant="ghost" size="sm" aria-label={`Remove ${team.name}`} onClick={onRemove}>
        Remove
      </HudButton>
      <select
        className="hud-field"
        aria-label={`${team.name} roster`}
        value={team.rosterName}
        onChange={(event) => {
          const selected = templates.find((template) => template.rosterName === event.target.value);
          if (selected) onChange(selected);
        }}
      >
        {builds.length === 0 && <option disabled value={team.rosterName}>{team.rosterName}</option>}
        {rosters.map((roster) => <option key={roster} value={roster}>{roster}</option>)}
      </select>
      <select
        className="hud-field"
        aria-label={`${team.name} build`}
        value={team.id}
        onChange={(event) => {
          const selected = builds.find((template) => template.id === event.target.value);
          if (selected) onChange(selected);
        }}
      >
        {!legal && <option disabled value={team.id}>Choose a legal build</option>}
        {builds.map((template) => (
          <option key={template.id} value={template.id}>{template.name} · {template.buildName}</option>
        ))}
      </select>
      {!legal && (
        <div className="col-span-full">
          <Notice tone="bad">
            {builds.length > 0 ? "This team breaks the selected rules. Choose another build." : "Choose another roster for these rules."}
          </Notice>
        </div>
      )}
    </li>
  );
}
