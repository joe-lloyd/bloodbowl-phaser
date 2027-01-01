interface RollWords {
  title: string;
  column: string;
  need?: string;
  note?: string;
}

const TITLES: readonly (readonly [RegExp, string, string?])[] = [
  [/^Really Stupid/, "Really stupid", "Stupid"],
  [/^Bone Head/, "Bone head", "Bone"],
  [/^Unchannelled Fury/, "Unchannelled fury", "Fury"],
  [/^Always Hungry \(Eat\)/, "Eaten?", "Eaten"],
  [/^Always Hungry/, "Always hungry", "Hungry"],
  [/^(?:Throw|Kick) Team-mate/, "Throw"],
  [/^Team-mate Scatter|^Bullseye Scatter/, "Scatter"],
  [/^Swoop/, "Swoop"],
  [/^Landing/, "Landing", "Land"],
  [/^Pickup|^Agility \(Pickup\)/, "Pick-up"],
  [/^Secure the Ball/, "Secure the ball", "Secure"],
  [/^Interception/, "Interception", "Intercept"],
  [/Armou?r/, "Armour"],
  [/^Injury/, "Injury"],
  [/^Casualty/, "Casualty"],
  [/^Lasting Injury/, "Lasting injury", "Lasting"],
  [/^Argue the Call/, "Argue the call", "Argue"],
  [/^Hypnotic Gaze/, "Gaze"],
  [/^Bounce/, "Bounce"],
  [/^Throw-in/, "Throw-in"],
  [/^Kickoff Deviate/, "Kick deviates", "Kick"],
  [/^Wall Ricochet/, "Ricochet"],
];

const NEEDS: readonly (readonly [RegExp, string])[] = [
  [/^Always Hungry|^Bribe/, "2+"],
  [/^Argue the Call/, "5+"],
];

const plainName = (rollType: string) => rollType.replace(/ \(.*| [—:] .*|: .*/, "");

const needOf = (rollType: string, description: string): string | undefined =>
  /needs (\d\+)/.exec(description)?.[1] ?? NEEDS.find(([shape]) => shape.test(rollType))?.[1];

const noteOf = (rollType: string): string | undefined => /^[^(]+?: (?:D\d+,? )?(.+)$/.exec(rollType)?.[1];

export function wordsOf(rollType: string, description = ""): RollWords {
  const [, title = plainName(rollType), column = title] = TITLES.find(([shape]) => shape.test(rollType)) ?? [];
  const [need, note] = [needOf(rollType, description), noteOf(rollType)];
  return { title, column, ...(need !== undefined && { need }), ...(note !== undefined && { note }) };
}
