import type { ActTwo } from "../../src/boundary/careerActTwo";
import { advance, nextStep } from "../../src/ui/career/act2/script";

export function stepTitles(start: ActTwo, length: number) {
  let two = start;
  return Array.from({ length }, () => {
    const title = nextStep(two)?.title;
    two = advance(two);
    return title;
  });
}
