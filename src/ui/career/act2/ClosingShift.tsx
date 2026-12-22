import type { ComponentProps } from "react";
import { PickList } from "./PickList";
import { advance } from "./script";
import { shirtLabel } from "./shirtLabel";
import { closeShift, dayPlaces, stayers } from "./belongings";
import type { Wages } from "./Wages";

export function ClosingShift({ run, two, checkpoint }: ComponentProps<typeof Wages>) {
  const places = dayPlaces(two);
  return <PickList place={4} title="The closing shift" label="Stays on days" most={places} options={stayers(two).map(player => ({ id: player.id, label: shirtLabel(player) }))}>
    {picked => <>
      <p>Len needs everybody for the last week. He can spare {places}, and Ash has her round.</p>
      <button className="cw-primary" onClick={() => { checkpoint({ ...run, actTwo: advance(closeShift(two, picked)) }); }}>Send the rest on nights</button>
    </>}
  </PickList>;
}
