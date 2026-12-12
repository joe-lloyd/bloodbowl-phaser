import {
  type PendingAdvancementRoll,
  type Player,
} from "../../../types/Player";
import { SkillCategory, SkillType } from "../../../types/Skills";
import {
  type AdvancementChoice,
  type AdvancementCosts,
  characteristicChoices,
  nextAdvancementCosts,
} from "../../../game/progression/progression";
import { CandidateOptions } from "./CandidateOptions";
import { SkillGrid } from "./SkillOption";
import {
  cx,
  HudButton,
  hudChoiceClass,
  Notice,
} from "../componentWarehouse/HudKit";

const CHOICE_TEXT =
  "px-3 py-2 font-hud-label text-hud-sm font-bold uppercase tracking-[0.04em] text-hud-bone";

export type SkillAccess = "primary" | "secondary";
export type AdvancementKind = Exclude<AdvancementChoice["kind"], "characteristic-fallback">;

const OPTION_HELP: Record<
  AdvancementKind,
  string
> = {
  "random-primary":
    "Pick a Primary category, roll two skills from it and keep one.",
  "chosen-primary": "Pick any legal skill from a Primary category.",
  "chosen-secondary": "Pick any legal skill from a Secondary category.",
  characteristic:
    "Roll a D8 to see which characteristics can improve, or take a chosen skill instead.",
};

export function AdvancementForm({
  player,
  savedRoll,
  kind,
  setKind,
  access,
  setAccess,
  category,
  setCategory,
  categories,
  skill,
  setSkill,
  skills,
  rollRandom,
  rollCharacteristic,
  applyChoice,
}: {
  player: Player;
  savedRoll: PendingAdvancementRoll | undefined;
  kind: AdvancementKind | null;
  setKind: (kind: AdvancementKind) => void;
  access: SkillAccess;
  setAccess: (access: SkillAccess) => void;
  category: SkillCategory | "";
  setCategory: (category: SkillCategory | "") => void;
  categories: SkillCategory[];
  skill: SkillType | "";
  setSkill: (skill: SkillType | "") => void;
  skills: SkillType[];
  rollRandom: () => void;
  rollCharacteristic: () => void;
  applyChoice: (choice: AdvancementChoice) => void;
}) {
  const costs = nextAdvancementCosts(player)!;
  const spp = player.spp ?? 0;
  if (savedRoll?.kind === "random-primary") {
    return (
      <div data-testid="advancement-form">
        <h2>Choose one saved result</h2>
        <Notice tone="good" role="status" className="mt-3">
          This roll is saved. You cannot roll again. {savedRoll.category} · {balance(costs.randomPrimary, spp)}
        </Notice>
        <CandidateOptions
          candidates={savedRoll.candidates}
          onChoose={(chosen) => {
            applyChoice({ kind: "random-primary", skill: chosen });
          }}
        />
      </div>
    );
  }
  return (
    <div data-testid="advancement-form">
      {savedRoll ? (
        <Notice tone="good" role="status" className="mt-3">
          This roll is saved. You cannot roll again. {balance(costs.characteristic, spp)}
        </Notice>
      ) : (
        <>
          <h2>{spp} SPP available</h2>
          <AdvancementOptions costs={costs} spp={spp} kind={kind} setKind={setKind} />
        </>
      )}

      {kind === "characteristic" && (
        <CharacteristicStep
          player={player}
          roll={savedRoll?.roll ?? null}
          rollCharacteristic={rollCharacteristic}
          access={access}
          setAccess={setAccess}
          category={category}
          setCategory={setCategory}
          skill={skill}
          setSkill={setSkill}
          skills={skills}
          applyChoice={applyChoice}
        />
      )}
      {kind && kind !== "characteristic" && (
        <div className="mt-3">
          <p className="text-hud-dim">
            {OPTION_HELP[kind]}
          </p>
          <SkillSelectors
            access={access}
            setAccess={setAccess}
            lockAccess
            category={category}
            setCategory={setCategory}
            categories={categories}
            showSkill={kind !== "random-primary"}
            skill={skill}
            setSkill={setSkill}
            skills={skills}
          />
          {kind === "random-primary" ? (
            <HudButton size="sm" className="mt-3" disabled={!category} onClick={rollRandom}>
              Roll two candidates
            </HudButton>
          ) : (
            <HudButton
              size="sm"
              className="mt-3"
              disabled={!skill}
              onClick={() =>
                skill &&
                applyChoice({
                  kind,
                  skill,
                })
              }
            >
              Confirm skill
            </HudButton>
          )}
        </div>
      )}
    </div>
  );
}

function balance(cost: number, spp: number) {
  const left = spp - cost;
  const detail = left < 0 ? `needs ${String(-left)} more` : `${String(left)} left`;
  return `${String(cost)} SPP · ${detail}`;
}

function AdvancementOptions({ costs, spp, kind, setKind }: {
  costs: AdvancementCosts;
  spp: number;
  kind: AdvancementKind | null;
  setKind: (kind: AdvancementKind) => void;
}) {
  const options: { kind: AdvancementKind; label: string; cost: number }[] = [
    { kind: "random-primary", label: "Random Primary", cost: costs.randomPrimary },
    { kind: "chosen-primary", label: "Choose Primary", cost: costs.chosenPrimary },
    { kind: "chosen-secondary", label: "Choose Secondary", cost: costs.chosenSecondary },
    { kind: "characteristic", label: "Characteristic", cost: costs.characteristic },
  ];
  return (
    <div
      className="mt-2 flex flex-wrap gap-2"
      role="group"
      aria-label="Advancement type"
    >
      {options.map((option) => {
        const short = option.cost - spp;
        return (
          <button
            type="button"
            key={option.kind}
            data-testid={`advancement-${option.kind}`}
            disabled={short > 0}
            aria-pressed={kind === option.kind}
            title={
              short > 0
                ? `Needs ${String(short)} more SPP`
                : OPTION_HELP[option.kind]
            }
            onClick={() => {
              setKind(option.kind);
            }}
            className={cx(hudChoiceClass(kind === option.kind), CHOICE_TEXT)}
          >
            <span className="block">{option.label}</span>
            <span className="block font-hud-body font-normal normal-case tracking-normal text-hud-dim">
              {balance(option.cost, spp)}
            </span>
            {short <= 0 && (
              <span aria-hidden className="mn-take-skill hidden">
                {kind === option.kind ? "Selected" : "Choose"}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function CharacteristicStep({
  player,
  roll,
  rollCharacteristic,
  access,
  setAccess,
  category,
  setCategory,
  skill,
  setSkill,
  skills,
  applyChoice,
}: {
  player: Player;
  roll: number | null;
  rollCharacteristic: () => void;
  access: SkillAccess;
  setAccess: (access: SkillAccess) => void;
  category: SkillCategory | "";
  setCategory: (category: SkillCategory | "") => void;
  skill: SkillType | "";
  setSkill: (skill: SkillType | "") => void;
  skills: SkillType[];
  applyChoice: (choice: AdvancementChoice) => void;
}) {
  if (roll === null) {
    return (
      <div className="mt-3">
        <p className="text-hud-dim">{OPTION_HELP.characteristic}</p>
        <HudButton size="sm" className="mt-3" onClick={rollCharacteristic}>
          Roll D8
        </HudButton>
      </div>
    );
  }
  return (
    <div className="mt-3">
      <p className="my-3 font-hud-label text-hud-lg font-bold uppercase text-hud-gold">
        Rolled {roll}
      </p>
      <div className="flex flex-wrap gap-2">
        {characteristicChoices(player, roll).map((stat) => (
          <button
            type="button"
            key={stat}
            onClick={() => {
              applyChoice({ kind: "characteristic", roll, stat });
            }}
            className={cx(hudChoiceClass(false), CHOICE_TEXT)}
          >
            Improve {stat}
          </button>
        ))}
      </div>
      <p className="mt-4 text-hud-dim">
        Or take a chosen skill at the spent Characteristic cost:
      </p>
      <SkillSelectors
        access={access}
        setAccess={setAccess}
        category={category}
        setCategory={setCategory}
        categories={
          access === "primary"
            ? (player.primary ?? [])
            : (player.secondary ?? [])
        }
        skill={skill}
        setSkill={setSkill}
        skills={skills}
      />
      <HudButton
        size="sm"
        className="mt-3"
        disabled={!skill}
        onClick={() =>
          skill &&
          applyChoice({
            kind: "characteristic-fallback",
            roll,
            skill,
            access,
          })
        }
      >
        Confirm skill fallback
      </HudButton>
    </div>
  );
}

function SkillSelectors({
  access,
  setAccess,
  lockAccess = false,
  category,
  setCategory,
  categories,
  showSkill = true,
  skill,
  setSkill,
  skills,
}: {
  access: SkillAccess;
  setAccess: (access: SkillAccess) => void;
  lockAccess?: boolean;
  category: SkillCategory | "";
  setCategory: (category: SkillCategory | "") => void;
  categories: SkillCategory[];
  showSkill?: boolean;
  skill: SkillType | "";
  setSkill: (skill: SkillType | "") => void;
  skills: SkillType[];
}) {
  return (
    <>
      <div className="mt-3 flex flex-wrap gap-2">
        {!lockAccess && (
          <select
            aria-label="Skill access"
            value={access}
            onChange={(event) => {
              setAccess(event.target.value as SkillAccess);
            }}
            className="hud-field w-auto max-w-full"
          >
            <option value="primary">Primary</option>
            <option value="secondary">Secondary</option>
          </select>
        )}
        <select
          aria-label="Skill category"
          value={category}
          onChange={(event) => {
            setCategory(event.target.value as SkillCategory | "");
          }}
          className="hud-field w-auto max-w-full disabled:opacity-60"
        >
          <option value="">Choose category</option>
          {categories.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      </div>
      {showSkill && category && (
        <SkillGrid skills={skills} selected={skill} onSelect={setSkill} />
      )}
    </>
  );
}
