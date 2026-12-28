interface DatedSave {
  readonly savedAt: number;
  readonly snapshot: unknown;
}

export function newerSave<Save extends DatedSave>(local: Save | null, cloud: Save | null): Save | null {
  //@ verify
  //@ ensures local === null && cloud === null ==> \result === null
  //@ ensures local !== null && cloud === null ==> \result === local
  //@ ensures local === null && cloud !== null ==> \result === cloud
  //@ ensures local !== null && cloud !== null && local.savedAt >= cloud.savedAt ==> \result === local
  //@ ensures local !== null && cloud !== null && local.savedAt < cloud.savedAt ==> \result === cloud
  if (!local) return cloud;
  if (!cloud) return local;
  return local.savedAt >= cloud.savedAt ? local : cloud;
}

export function olderSave<Save extends DatedSave>(local: Save | null, cloud: Save | null): Save | null {
  //@ verify
  //@ ensures local === null || cloud === null ==> \result === null
  //@ ensures local !== null && cloud !== null ==> (newerSave(local, cloud) === local && \result === cloud) || (newerSave(local, cloud) === cloud && \result === local)
  if (!local || !cloud) return null;
  return local.savedAt >= cloud.savedAt ? cloud : local;
}
