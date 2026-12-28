interface MatchDice {
  readonly initialSeed: number;
}

interface SavedMatch {
  readonly savedAt: number;
  readonly rng: MatchDice;
  readonly snapshot: unknown;
}

export function isSameMatch(one: SavedMatch, two: SavedMatch): boolean {
  //@ verify
  //@ ensures \result === true ==> one.rng.initialSeed === two.rng.initialSeed
  //@ ensures one.rng.initialSeed === two.rng.initialSeed ==> \result === true
  return one.rng.initialSeed === two.rng.initialSeed;
}

function newerSave<Save extends SavedMatch>(first: Save | null, second: Save | null): Save | null {
  //@ verify
  //@ ensures first === null && second === null ==> \result === null
  //@ ensures first !== null && second === null ==> \result === first
  //@ ensures first === null && second !== null ==> \result === second
  //@ ensures first !== null && second !== null && first.savedAt >= second.savedAt ==> \result === first
  //@ ensures first !== null && second !== null && first.savedAt < second.savedAt ==> \result === second
  if (!first) return second;
  if (!second) return first;
  return first.savedAt >= second.savedAt ? first : second;
}

export function currentMatch<Save extends SavedMatch>(device: Save | null, account: Save | null, parked: Save | null): Save | null {
  //@ verify
  //@ ensures \result === null ==> device === null && account === null && parked === null
  //@ ensures \result !== null ==> \result === device || \result === account || \result === parked
  //@ ensures \result !== null && device !== null ==> \result.savedAt >= device.savedAt
  //@ ensures \result !== null && account !== null ==> \result.savedAt >= account.savedAt
  //@ ensures \result !== null && parked !== null ==> \result.savedAt >= parked.savedAt
  return newerSave(newerSave(device, account), parked);
}

function unlessSameMatch<Save extends SavedMatch>(save: Save | null, current: Save | null): Save | null {
  //@ verify
  //@ ensures \result !== null ==> \result === save
  //@ ensures \result !== null && current !== null ==> \result.rng.initialSeed !== current.rng.initialSeed
  //@ ensures save !== null && current !== null && save.rng.initialSeed !== current.rng.initialSeed ==> \result === save
  if (!save || !current) return null;
  return isSameMatch(save, current) ? null : save;
}

export function otherMatch<Save extends SavedMatch>(device: Save | null, account: Save | null, parked: Save | null): Save | null {
  //@ verify
  //@ ensures \result !== null ==> \result === device || \result === account || \result === parked
  //@ ensures \result !== null ==> forall(current: SavedMatch, currentMatch(device, account, parked) === current ==> \result.rng.initialSeed !== current.rng.initialSeed)
  //@ ensures device !== null ==> forall(current: SavedMatch, currentMatch(device, account, parked) === current && device.rng.initialSeed !== current.rng.initialSeed ==> \result !== null && \result.savedAt >= device.savedAt)
  //@ ensures account !== null ==> forall(current: SavedMatch, currentMatch(device, account, parked) === current && account.rng.initialSeed !== current.rng.initialSeed ==> \result !== null && \result.savedAt >= account.savedAt)
  //@ ensures parked !== null ==> forall(current: SavedMatch, currentMatch(device, account, parked) === current && parked.rng.initialSeed !== current.rng.initialSeed ==> \result !== null && \result.savedAt >= parked.savedAt)
  const current = currentMatch(device, account, parked);
  const rival = newerSave(unlessSameMatch(device, current), unlessSameMatch(account, current));
  return newerSave(rival, unlessSameMatch(parked, current));
}
