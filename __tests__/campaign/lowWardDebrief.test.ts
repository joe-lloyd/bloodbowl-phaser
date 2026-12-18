import { describe, expect, it } from "vitest";
import type { Career, Outing, Result } from "../../src/boundary/career";
import { debrief } from "../../src/ui/career/debriefs";

function result(side: Result["side"], extra: Partial<Result> = {}): Result {
  return { side, number: 0, turns: 4, scorer: "", choice: 0, dead: [], hurt: [], ...extra };
}

function career(days: Outing[], results: Result[]): Career {
  return {
    name: "Renn", club: "Rags", crew: "Human", origin: "Human", talent: "Dodge",
    week: { days, honest: true }, results: [result("draw"), ...results],
  };
}

const guests: Outing[] = ["Pip", "Wick", "Nell", "Brass", "Training", "Training"];

describe("Low Ward debrief", () => {
  it.each([
    {
      run: career(["Pip"], [result("us")]),
      title: "Monday · Bent Penny · Full time",
      lines: [
        [5, "Four turns and you held it. I had you at ten to one. I’ve just paid myself out of my own pocket."],
        [14, "So you’re signed. That means no more bets on us."],
        [5, "Signed. No bets on you. Venn, though. Venn’s a sure thing to lose his temper by Sunday."],
        [-1, "Shirt four. Every time you go down, shout it. I’ll count you back in."],
      ],
    },
    {
      run: career(["Pip", "Training", "Wick"], [result("them"), result("them", { dead: [{ number: 5, name: "Wick" }], hurt: [1, 4] })]),
      title: "Wednesday · Sluice gates · Full time",
      lines: [
        [14, "Wick didn’t get up."],
        [-1, "Leave the shirt on its peg. The docks will fill it."],
        [13, "Pip and I are limping. Two days out, unless we pay the infirmary."],
      ],
    },
    {
      run: career(guests, [result("us"), result("us"), result("us"), result("us"), result("draw", { hurt: [5] })]),
      title: "Sunday · Crown Stadium · Half-time",
      lines: [
        [6, "Kept out? It’s a friendly. Did nobody tell you it was a friendly?"],
        [14, "Kit’s stopped waving."],
        [-1, "Last drive. They’ll come at us with everything now."],
        [13, "Wick is limping. They sit out the last drive."],
      ],
    },
  ])("plays $title for the result", ({ run, title, lines }) => {
    const scene = debrief(run);
    expect(scene?.title).toBe(title);
    expect(scene?.words.map(w => [w.speaker, w.text])).toEqual(lines);
  });

  it("stays quiet after a service visit", () => {
    expect(debrief(career(["Pip", "Training"], [result("us")]))).toBeUndefined();
  });
});
