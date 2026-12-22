import type { Career } from "../../../boundary/career";
import type { ActTwo } from "../../../boundary/careerActTwo";
import { beginSeason } from "./acts";
import { buried } from "./lost";
import { RecordPage } from "./RecordPage";
import { nextHomeDate } from "./seasons";
import { SeasonResults } from "./Table";
import { seasonPoints } from "./seasonPoints";

interface Props {
  run: Career;
  two: ActTwo;
  checkpoint: (next: Career) => void;
}

function PlayOn({ run, two, checkpoint, label }: Props & { label: string }) {
  return <button className="cw-primary" onClick={() => { checkpoint({ ...run, actTwo: beginSeason(two) }); }}>{label} →</button>;
}

export function LastPage(props: Props) {
  const { run, two } = props;
  const shirts = [...two.club].sort((a, b) => a.number - b.number);
  return <RecordPage club={run.club} two={two} headline="Holders of the city shield" final="The final" next={<PlayOn {...props} label="Play next season" />}>
    <ol className="a2-lineup" aria-label="Shirts">{shirts.map(({ id, number, name, position }) => <li key={id}><b>#{number} {name}</b><span>{position}</span></li>)}</ol>
    <p>On the wall · {buried(two).join(", ") || "Seven flowers"}</p>
    <p>On the other sheet · #12 A. Venn, signed</p>
    <p>First home game · {nextHomeDate}</p>
  </RecordPage>;
}

export function SeasonOver(props: Props) {
  const { run, two } = props;
  return <RecordPage club={run.club} two={two} headline={"Season " + String(two.seasons ?? 1) + " · " + String(seasonPoints(two)) + " points"} final="Last fixture" next={<PlayOn {...props} label="Play another season" />}>
    <SeasonResults two={two} />
  </RecordPage>;
}
