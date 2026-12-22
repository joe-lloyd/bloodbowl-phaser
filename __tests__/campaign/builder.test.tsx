import { act } from "react";
import { expect, it } from "vitest";
import type { Career } from "../../src/boundary/career";
import { fixtureValue } from "../../src/testing/fixtureValue";
import { Builder } from "../../src/ui/career/Builder";
import { prepareDrive } from "../../src/ui/career/drives";
import { mountInto, unmountFrom } from "../utils/reactMount";

it.each([
  { race: "Goblin", gender: "Female", body: "f", stats: ["6", "2", "3+", "4+", "8+"], skills: ["Dodge", "Right Stuff", "Stunty", "Sure Hands"] },
  { race: "Orc", gender: "Male", body: "m", stats: ["5", "3", "3+", "4+", "10+"], skills: ["Block"] },
])("fields the $race shown on the card, with hires of the same race", async ({ race, gender, body, stats, skills }) => {
  const { container, root } = mountInto();
  const started: Career[] = [];
  act(() => { root.render(<Builder uid={null} start={run => { started.push(run); }} />); });
  const texts = (selector: string) => [...container.querySelectorAll(selector)].map(node => node.textContent);
  const press = (label: string) => {
    act(() => { fixtureValue([...container.querySelectorAll("button")].find(node => node.textContent.startsWith(label))).click(); });
  };
  press(race);
  press(gender);
  expect(texts("[aria-pressed=true]")).toEqual([race, gender]);
  expect(texts("dd")).toEqual(stats);
  expect(texts("li")).toEqual(skills);
  press("Begin Act I");
  await unmountFrom(container, root);

  const run = fixtureValue(started[0]);
  const hero = fixtureValue(prepareDrive(run, 0).teams[0].players[0]);
  expect(hero).toMatchObject({ playerName: "Renn", artRoster: race, appearance: { body } });
  expect(hero.skills.map(skill => skill.type)).toEqual(skills);
  const pub: Career = { ...run, week: undefined, results: [{ side: "draw", number: 0, choice: 0, scorer: "", turns: 2, dead: [], hurt: [] }] };
  expect(prepareDrive(pub, 0).teams[0].players.slice(1, 3).map(({ playerName, artRoster }) => [playerName, artRoster])).toEqual([["Bell", race], ["Rook", race]]);
});
