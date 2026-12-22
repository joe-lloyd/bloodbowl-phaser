import type { ComponentProps } from "react";
import { PickList } from "./PickList";
import { comeBack, firstBack, nightShift } from "./rota";
import { advance } from "./script";
import { shirtLabel } from "./shirtLabel";
import type { Wages } from "./Wages";

export function FirstBack({ run, two, checkpoint }: ComponentProps<typeof Wages>) {
  const places = firstBack(two);
  return <PickList place={4} title="Who comes back first?" label="Back on days" most={places} options={nightShift(two).map(player => ({ id: player.id, label: shirtLabel(player) }))}>
    {picked => <>
      <p>Len can let {places} go before the first fixture. The rest come back over the next two, and a visit brings one back sooner.</p>
      <button className="cw-primary" disabled={picked.length < places} onClick={() => { checkpoint({ ...run, actTwo: advance(comeBack(two, picked)) }); }}>Tell Len</button>
    </>}
  </PickList>;
}
