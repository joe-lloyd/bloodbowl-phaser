import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { setupMatch } from "../../src/gallery/fixtures";
import { VARIANTS } from "../../src/gallery/variants";
import { PAGE_VARIANTS } from "../../src/gallery/pageVariants";
import { ServiceContainer } from "../../src/services/ServiceContainer";
import {
  foulPreview,
  interceptPreviewLine,
} from "../../src/game/rules/rollPreview";
import { getSkill, SkillType } from "../../src/types/Skills";
import { PlayerStatus } from "../../src/types/Player";
import { runMatch } from "../../src/simulation/runMatch";
import { plannerCoach } from "../../src/simulation/ai/planner";
import { heuristicCoach } from "../../src/simulation/coaches/heuristic";
import { RosterName } from "../../src/types/Team";

const ODDS = /%|\bchances?\b|\bodds\b|\bprobab/i;
const SKIPPED_TITLES = new Set(["Dice Log text size"]);
const LABEL_ATTRIBUTES = ["aria-label", "title", "alt", "placeholder"];

function readableText(root: HTMLElement): string[] {
  const out: string[] = [];
  const walk = (node: Node) => {
    if (node instanceof HTMLStyleElement) return;
    if (node instanceof HTMLElement && SKIPPED_TITLES.has(node.title)) return;
    if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim())
      out.push(node.textContent.trim());
    if (node instanceof HTMLElement)
      for (const attr of LABEL_ATTRIBUTES) {
        const value = node.getAttribute(attr);
        if (value) out.push(value);
      }
    node.childNodes.forEach(walk);
  };
  walk(root);
  return out;
}

const drawingContext = new Proxy(
  {},
  { get: (_context, name) => (name === "measureText" ? () => ({ width: 0 }) : () => undefined) }
);

beforeAll(() => {
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
    configurable: true,
    value: (kind: string) => (kind === "2d" ? drawingContext : null),
  });
});

const pages = new Set(PAGE_VARIANTS.map((v) => v.id));
const hudVariants = VARIANTS.filter((v) => !pages.has(v.id));
type HudVariant = (typeof hudVariants)[number];

async function textShownBy(variant: HudVariant): Promise<string[]> {
  vi.useFakeTimers();
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  variant.prepare?.();
  const fx = setupMatch(variant.fixture);
  let cleanup: void | (() => void) | undefined;
  try {
    await act(async () => {
      root.render(<>{variant.view(fx)}</>);
    });
    await act(async () => {
      cleanup = variant.drive?.(fx);
    });
    const shown = new Set<string>();
    for (let step = 0; step < 40; step++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(40);
        await vi.dynamicImportSettled();
      });
      for (const text of readableText(document.body)) shown.add(text);
    }
    return [...shown];
  } finally {
    if (typeof cleanup === "function") cleanup();
    await act(async () => {
      root.unmount();
    });
    document.body.replaceChildren();
    ServiceContainer.reset();
    vi.useRealTimers();
  }
}

const showsOdds = (text: string) => ODDS.test(text) || /\d\.\d/.test(text);
const numberBesideTarget = (text: string) => /\d/.test(text.replaceAll(/\b[2-6]\+/g, ""));

async function coachNotes(): Promise<string[]> {
  const recording = await runMatch({
    seed: 3,
    rosters: [RosterName.HUMAN, RosterName.SKAVEN],
    coaches: [plannerCoach, heuristicCoach],
    maxCommands: 300,
  });
  return recording.steps.flatMap((step) => (step.note ? [step.note] : []));
}

describe("no odds on a coach's screen", () => {
  it.each(hudVariants.map((v) => [v.id, v] as const))(
    "gallery screen %s shows roll targets and no odds",
    async (_id, variant) => {
      const shown = await textShownBy(variant);
      expect(shown.filter((text) => ODDS.test(text))).toEqual([]);
    }
  );

  it("explains the computer coach's moves with roll targets only", async () => {
    const notes = await coachNotes();
    expect(notes.length).toBeGreaterThan(50);
    expect(notes.filter((note) => showsOdds(note))).toEqual([]);
    expect(notes.filter((note) => numberBesideTarget(note))).toEqual([]);
  }, 60_000);
});

describe("roll previews", () => {
  it("gives a Lone Fouler's foul and an interceptor their rolls", () => {
    const fx = setupMatch({ scenario: "block-injury-test" });
    const fouler = fx.player(1, 0);
    const target = fx.player(2, 0);
    fouler.skills = [...fouler.skills, getSkill(SkillType.LONE_FOULER)];
    fouler.gridPosition = { x: 10, y: 5 };
    target.gridPosition = { x: 11, y: 5 };
    target.status = PlayerStatus.PRONE;
    const foul = foulPreview(
      fouler,
      target,
      [fouler, target],
      fx.services.gameService.getState()
    );
    expect(foul.lines).toEqual([
      "Armour: 10+",
      "Lone Fouler may re-roll the armour roll",
      "A double sends the fouler off.",
    ]);
    const interceptor = fx.player(2, 1);
    expect(
      interceptPreviewLine(interceptor, [fouler], fx.services.gameService.getState())
    ).toEqual({ line: "Intercept #2: 6+", accurate: 6, inaccurate: 6 });
    ServiceContainer.reset();
  });
});
