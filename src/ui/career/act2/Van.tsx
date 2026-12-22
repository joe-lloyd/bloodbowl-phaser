import type { ComponentProps } from "react";
import { goods } from "../../../boundary/careerActTwo";
import { rescues } from "./cup";
import { PickList } from "./PickList";
import { advance } from "./script";
import { loadVan } from "./belongings";
import { belongings, goodsNames, vanLoad } from "./goods";
import type { Wages } from "./Wages";

const counted = ["nothing", "one thing", "two things", "three things"];

export function Van({ run, two, checkpoint }: ComponentProps<typeof Wages>) {
  const most = Math.min(rescues(two), belongings(two).length);
  return <PickList place={2} title="The van" label="Keep" most={most} options={belongings(two).map(id => ({ id, label: goodsNames[id] }))}>
    {picked => {
      const next = loadVan(two, goods.filter(item => picked.includes(item)));
      return <>
        <p>You can keep {counted[most]}. The shirts go into storage either way.</p>
        <p>In the van · {vanLoad(next)}</p>
        <button className="cw-primary" onClick={() => { checkpoint({ ...run, actTwo: advance(next) }); }}>Let him load</button>
      </>;
    }}
  </PickList>;
}
