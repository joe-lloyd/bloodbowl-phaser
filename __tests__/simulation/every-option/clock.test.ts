import { optionSuite } from "./harness";
import { EVERY_OPTION } from "./boards";

const { title, cases } = EVERY_OPTION.clock;

optionSuite(title, cases);
