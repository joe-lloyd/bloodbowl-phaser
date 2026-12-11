import { optionSuite } from "./harness";
import { EVERY_OPTION } from "./boards";

const { title, cases } = EVERY_OPTION.choices;

optionSuite(title, cases);
