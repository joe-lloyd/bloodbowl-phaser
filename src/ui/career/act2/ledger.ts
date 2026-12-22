export const opening = { crowns: 20, supporters: 20 };

export const cupReward = {
  won: { crowns: 10, supporters: 10 },
  shared: { crowns: 5, supporters: 5 },
  lost: { crowns: 0, supporters: 0 },
};

export const promotionBar = 6;

export const purse = { won: 6, drawn: 3, lost: 1 };
export const touchdownBonus = 1;
export const gate = { base: 4, supportersPerCrown: 5 };
export function gateTaken(supporters: number) {
  return gate.base + Math.floor(supporters / gate.supportersPerCrown);
}

export const following = { homeWin: 3, draw: 1, death: -2 };
export const idaDeal = { crowns: 5, supporters: 3 };
export const venns = { stake: 10, reckless: 5 };
export const postage = 3;
export const pipsDebt = 12;
export const throwFound = { supporters: -6 };
export const kitWelcome = { owed: -1, cold: -3 };
export const gloryLost = { supporters: -1 };
export const startsKept = 3;
export const absence = { badlyHurt: 0, missNextGame: 1, serious: 2 };
export const leaguePoints = { won: 3, drawn: 1, lost: 0 };
export const building = { towpathDays: 2, roof: 6, treatment: 4, roofGate: 2, goods: 2 };
export const crossing = { crowns: 4, supporters: 2 };
export const cupSaves = [2, 1, 0, 0];
export const chitsForSave = 2;
export const lastDayShift = 2;
export const collection = { crowns: 4, cartage: 2 };
export const hosting = { supporters: 4 };
export const returnWeeks = 3;
export const wage = { crown: 12, season: 3 };
export const promotionPoints = 8;
export const clubRerolls = 1;
export const minimumSide = 7;
export const fullSquad = 11;

export const weekDays = 3;
export const rent = 10;
export const seizure = { supporters: -3 };
export const treatFee = 3;
export const workPay = 4;
export const trainSpp = 1;
export const quirkEffects = {
  hero: 1, crowd: 2, glass: 1, stitcher: 1, study: 1, job: 2,
  homesick: { every: 4 }, gambler: { every: 3, crowns: -2 }, lips: { every: 4, rent: 1 }, omens: { every: 3 },
};
