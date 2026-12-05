import { describe, expect, it } from "vitest";
import { labInventory } from "../../scripts/coach/policy-lab/teams";
import {
  type PolicyJob,
  carriesSkill,
  policySchedule,
  withDepletedPairs,
  withSkill,
} from "../../scripts/coach/policy-study/schedule";
import { SkillType } from "../../src/types/Skills";
import { fixtureValue } from "../../src/testing/fixtureValue";

const variants = labInventory("sevens");
const teams = new Map(variants.map((v) => [v.id, v.team]));
const getTeam = (id: string) => structuredClone(fixtureValue(teams.get(id)));

function startingTeam(job: PolicyJob, side: 0 | 1) {
  const team = getTeam(job.variantIds[side]);
  const absent = new Set(job.absent?.[side]);
  team.players = team.players.filter((p) => !absent.has(p.number));
  return team;
}

describe("the lab's skill filter", () => {
  it("keeps exactly the games where a team starts with the skill", () => {
    const jobs = withDepletedPairs(policySchedule(variants, false, 3_880_400_000, true), getTeam);
    const kept = withSkill(jobs, startingTeam, SkillType.FUMBLEROOSKI);
    const keptIds = new Set(kept.map((job) => job.id));
    const carries = (job: PolicyJob) =>
      carriesSkill(startingTeam(job, 0), SkillType.FUMBLEROOSKI) ||
      carriesSkill(startingTeam(job, 1), SkillType.FUMBLEROOSKI);
    expect({
      kept: kept.length,
      keptWithout: kept.filter((job) => !carries(job)).length,
      droppedWith: jobs.filter((job) => !keptIds.has(job.id) && carries(job)).length,
    }).toEqual({ kept: 640, keptWithout: 0, droppedWith: 0 });
  });
});
