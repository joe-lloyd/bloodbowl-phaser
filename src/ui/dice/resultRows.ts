const ONE_ROW = 6;

export function resultRows(teams: readonly string[]): number[][] {
  const all = teams.map((_team, index) => index);
  if (teams.length <= ONE_ROW) return [all];
  const isFirst = (index: number) => teams[index] === teams[0];
  const ours = all.filter((index) => isFirst(index));
  if (ours.length < teams.length) return [ours, all.filter((index) => !isFirst(index))];
  const half = Math.ceil(teams.length / 2);
  return [all.slice(0, half), all.slice(half)];
}
