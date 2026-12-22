import type { Career } from "../../../boundary/career";
import type { ActTwo } from "../../../boundary/careerActTwo";
import { pointsFor, standings } from "./league";
import { promotionPoints } from "./ledger";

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

export function PromotionTable({ two }: { two: ActTwo }) {
  const results = two.fixtures ?? [];
  const points = results.reduce((sum, { us, them }) => sum + pointsFor(us, them), 0);
  return <table className="a2-table" aria-label="Promotion round">
    <thead><tr><th scope="col">Promotion round</th><th scope="col">Score</th><th scope="col">Pts</th></tr></thead>
    <tbody>
      {results.map(({ opponent, us, them }) => <tr key={opponent}><th scope="row">{opponent}</th><td>{us} – {them}</td><td>{pointsFor(us, them)}</td></tr>)}
      <tr data-ours="true"><th scope="row">Points · {promotionPoints} go straight to the final</th><td /><td>{points}</td></tr>
    </tbody>
  </table>;
}
