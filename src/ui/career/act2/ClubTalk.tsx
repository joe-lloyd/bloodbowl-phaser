import type { ComponentProps } from "react";
import type { ActTwo } from "../../../boundary/careerActTwo";
import { Talk } from "../Ward";
import { understudied } from "./understudy";

type Props = Omit<ComponentProps<typeof Talk>, "report"> & { two: ActTwo };

export function ClubTalk({ two, scene, finishLabel = "Squad sheet", ...props }: Props) {
  return <Talk {...props} report="" finishLabel={finishLabel} scene={understudied(scene, two)} />;
}
