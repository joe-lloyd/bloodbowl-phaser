const WALK_ROLL = /^(?:Dodge|Rush|Jump)\b|^Agility \(Pickup\)/;

export function isWalkRoll(rollType: string | undefined): boolean {
  return rollType !== undefined && WALK_ROLL.test(rollType);
}
