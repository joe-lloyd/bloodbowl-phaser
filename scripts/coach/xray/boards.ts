import { EVERY_OPTION } from "../../../__tests__/simulation/every-option/boards";

const slug = (name: string) =>
  name
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, "-")
    .replaceAll(/^-|-$/g, "");

export const XRAY_BOARDS = Object.entries(EVERY_OPTION).flatMap(
  ([group, { cases }]) =>
    cases.map((option, index) => ({
      id: `${group}/${String(index + 1)}-${slug(option.name)}`,
      title: option.name,
      group,
      build: option.board,
    }))
);

export type XrayEntry = (typeof XRAY_BOARDS)[number];
