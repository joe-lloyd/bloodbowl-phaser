function isSeated(value: object): value is { id: string } {
  const isPlayer = "playerName" in value && "teamId" in value;
  const isTeam = "rosterName" in value && "players" in value;
  return "id" in value && (isPlayer || isTeam);
}

export function hostText(data: unknown): string | undefined {
  return JSON.stringify(data, (_key, value: unknown) =>
    typeof value === "object" && value !== null && isSeated(value) ? value.id : value
  );
}
