import { expect, it } from "vitest";
import { enumerateDecision } from "../../../src/simulation/candidates";
import { createPlannerCoach } from "../../../src/simulation/ai/planner";
import { chooseAndExecute, optionSuite } from "./harness";
import { EVERY_OPTION } from "./boards";
import { chomps, fastCarrier } from "./chompCases";

const { title, cases } = EVERY_OPTION.chomp;

optionSuite(title, cases);

it("chomps the fast carrier before the team-mate's risky block", async () => {
  const subject = fastCarrier();
  const point = await enumerateDecision(subject, null);
  const { command } = await chooseAndExecute(subject, createPlannerCoach(), point);
  expect(command).toMatchObject(chomps(subject));
});
