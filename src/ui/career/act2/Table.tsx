import type { Career } from "../../../boundary/career";
import type { ActTwo } from "../../../boundary/careerActTwo";
import { pointsFor, standings } from "./league";
import { chits } from "./cup";
import { chitsForSave, promotionPoints } from "./ledger";
import { seasonPoints } from "./seasonPoints";
import { points } from "./secondGate";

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

export function SeasonTable({ two }: { two: ActTwo }) {
  return <table className="a2-table" aria-label="First Division">
    <thead><tr><th scope="col">First Division</th><th scope="col">Score</th></tr></thead>
    <tbody>
      {(two.fixtures ?? []).map(({ opponent, us, them }) => <tr key={opponent}><th scope="row">{opponent}</th><td>{us} – {them}</td></tr>)}
      <tr data-ours="true"><th scope="row">Wage chits · {chitsForSave} buy one thing back</th><td>{chits(two)}</td></tr>
      {two.cup?.rows.map(({ club, points: scored }) => <tr key={"cup " + club}><th scope="row">Closing cup · {club}</th><td>{scored}</td></tr>)}
    </tbody>
  </table>;
}

export function ReturnTable({ two }: { two: ActTwo }) {
  return <table className="a2-table" aria-label="Next season">
    <thead><tr><th scope="col">Next season</th><th scope="col">Score</th><th scope="col">Home and away</th></tr></thead>
    <tbody>{(two.fixtures ?? []).map(({ opponent, us, them }) => <tr key={opponent}><th scope="row">{opponent}</th><td>{us} – {them}</td><td>Signed</td></tr>)}</tbody>
  </table>;
}

export function SeasonResults({ two }: { two: ActTwo }) {
  return <table className="a2-table" aria-label="Season">
    <thead><tr><th scope="col">Season {two.seasons ?? 1}</th><th scope="col">Score</th><th scope="col">Pts</th></tr></thead>
    <tbody>
      {(two.fixtures ?? []).map(({ opponent, us, them, home }) => <tr key={opponent + String(home)}><th scope="row">{opponent} {home ? "at home" : "away"}</th><td>{us} – {them}</td><td>{pointsFor(us, them)}</td></tr>)}
      <tr data-ours="true"><th scope="row">Points</th><td /><td>{seasonPoints(two)}</td></tr>
    </tbody>
  </table>;
}

export function PromotionTable({ two }: { two: ActTwo }) {
  const results = (two.fixtures ?? []).slice(0, 4);
  return <table className="a2-table" aria-label="Promotion round">
    <thead><tr><th scope="col">Promotion round</th><th scope="col">Score</th><th scope="col">Pts</th></tr></thead>
    <tbody>
      {results.map(({ opponent, us, them }) => <tr key={opponent}><th scope="row">{opponent}</th><td>{us} – {them}</td><td>{pointsFor(us, them)}</td></tr>)}
      <tr data-ours="true"><th scope="row">Points · {promotionPoints} go straight to the final</th><td /><td>{points(two)}</td></tr>
    </tbody>
  </table>;
}
