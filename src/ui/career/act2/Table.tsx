import type { Career } from "../../../boundary/career";
import type { ActTwo } from "../../../boundary/careerActTwo";
import { standings } from "./league";

const columns = [["played", "P", "Played"], ["won", "W", "Won"], ["drawn", "D", "Drawn"], ["lost", "L", "Lost"], ["points", "Pts", "Points"]] as const;

export function LeagueTable({ run, two }: { run: Career; two: ActTwo }) {
  return <table className="a2-table" aria-label="League table">
    <thead><tr><th scope="col">Club</th>{columns.map(([key, short, long]) => <th key={key} scope="col" title={long}>{short}</th>)}</tr></thead>
    <tbody>{standings(run, two).map(row => <tr key={row.ours ? "ours" : row.club} data-ours={row.ours}>
      <th scope="row">{row.club}</th>
      {columns.map(([key]) => <td key={key}>{row[key]}</td>)}
    </tr>)}</tbody>
  </table>;
}
