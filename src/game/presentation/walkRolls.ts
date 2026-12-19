const WALK_ROLL = /^(?:Dodge|Rush|Jump|Pickup|Secure the Ball)\b|^Agility \(Pickup\)/;
const HURT_ROLL = /^(?:(?:Foul )?Armour Roll\b|Armor Check$|Injury Roll\b|Injury by the Crowd\b)/;

export const BLOCK_ROLL = "Block Roll";

export function isWalkRoll(rollType: string | undefined): boolean {
  return rollType !== undefined && WALK_ROLL.test(rollType);
}

export function freezesTime(rollType: string | undefined): boolean {
  if (rollType === undefined) return false;
  return rollType === BLOCK_ROLL || WALK_ROLL.test(rollType) || HURT_ROLL.test(rollType);
}
