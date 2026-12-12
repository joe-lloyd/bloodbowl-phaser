import { SkillType } from "../../src/types/Skills";

type SkillUse = "chooses" | "prices" | "engine" | "ignores";

interface CoachUse {
  use: SkillUse;
  note: string;
}

const chooses = (note: string): CoachUse => ({ use: "chooses", note });
const prices = (note: string): CoachUse => ({ use: "prices", note });
const ignores = (note: string): CoachUse => ({ use: "ignores", note });
const engine = (note: string): CoachUse => ({ use: "engine", note });

const REROLL = "Its re-roll is counted in the odds.";
const BLOCK_DICE = "Counted in the block dice odds.";
const INJURY = "Counted in the injury odds.";
const PASSING = "Counted in pass, catch or interception odds.";
const GATE = "Plans count its roll before the action.";
const DODGE_ODDS = "Counted in dodge odds.";
const JUMPS = "Plans jumps over any square on its routes.";
const replaces = (pays: string) =>
  chooses(`Plans it in place of a block, alone or on a Blitz, when ${pays}.`);
const ARMOUR_OR_ONE = "the armour roll beats the risk of rolling a 1";
const TEAM_MATE_THROW = "Counted when it aims a team-mate throw.";
const ACCEPTS =
  "The planner accepts both Punt re-rolls. It cannot see either original roll in the offer.";
const WEIGHS = (when: string) => chooses(`Weighs the reaction: ${when}.`);

export const SKILL_USE: Record<SkillType, CoachUse> = {
  [SkillType.CATCH]: prices(REROLL),
  [SkillType.DEFENSIVE]: prices("Cancels assists in the block dice odds."),
  [SkillType.DIVING_CATCH]: prices(PASSING),
  [SkillType.DIVING_TACKLE]: prices(
    "Rates the player as a threat to runners. Checks the dive after any dodge or jump re-roll. A natural six still succeeds."
  ),
  [SkillType.DODGE]: prices(
    "Counts the dodge re-roll and the chance to turn a Stumble into a push. Tackle cancels both."
  ),
  [SkillType.HIT_AND_RUN]: WEIGHS(
    "it steps away when the new square is worth more"
  ),
  [SkillType.JUMP_UP]: chooses(
    "Gets up for free to move. Weighs a Block from prone using the Agility test with a +1 modifier."
  ),
  [SkillType.LEAP]: chooses(JUMPS),
  [SkillType.SAFE_PAIR_OF_HANDS]: engine(
    "The game offers a landing square after a qualifying fall. The initial block estimate leaves out controlled placement."
  ),
  [SkillType.SIDESTEP]: prices(
    "Takes a scoring square when the carrier stays up. Otherwise weighs safety and a possible second block."
  ),
  [SkillType.SPRINT]: prices("Allows a third rush on routes and when judging scoring range."),
  [SkillType.SURE_FEET]: prices(REROLL),
  [SkillType.DIRTY_PLAYER]: prices(INJURY),
  [SkillType.EYE_GOUGE]: engine(
    "The game removes assists after a push. Plans do not value denying that future assist."
  ),
  [SkillType.FUMBLEROOSKI]: chooses(
    "Plans dropping the ball for a team-mate to pick up, or to leave it where it can pick it up again."
  ),
  [SkillType.LETHAL_FLIGHT]: prices(
    "Counts the injury bonus when aiming a Right Stuff team-mate at an opponent."
  ),
  [SkillType.LONE_FOULER]: prices(REROLL),
  [SkillType.PILE_DRIVER]: WEIGHS("the free foul beats lying prone"),
  [SkillType.PUT_THE_BOOT_IN]: prices(
    "Uses the foul assist rules to count a marked helper, including cancellation by Defensive."
  ),
  [SkillType.QUICK_FOUL]: engine(
    "The game permits another move. The foul estimate ends at the foul."
  ),
  [SkillType.SABOTEUR]: engine(
    "The first block estimate misses the chance that the attacker falls and the defender goes to the KO box."
  ),
  [SkillType.SHADOWING]: WEIGHS(
    "it follows when the mover's square is worth more"
  ),
  [SkillType.SNEAKY_GIT]: prices("Counted in the chance of being sent off."),
  [SkillType.VIOLENT_INNOVATOR]: engine(
    "The game awards star player points. The coach gives no extra match value for earning them."
  ),
  [SkillType.BLOCK]: prices(
    "Keeps the player standing on Both Down unless Wrestle intervenes."
  ),
  [SkillType.DAUNTLESS]: prices(
    "Combines the dice for a failed roll and a successful match of base Strength. Assists still count. Strength 6 or more cannot be matched."
  ),
  [SkillType.FEND]: prices(
    "When Fend prevents a follow-up, the planner leaves the second block out of its push choice."
  ),
  [SkillType.FRENZY]: prices(
    "Compares second blocks from the new squares when choosing a push. The initial block estimate still stops after one hit."
  ),
  [SkillType.KICK]: ignores(ACCEPTS),
  [SkillType.PRO]: chooses(
    "Weighs a Pro re-roll of one block die against the dice it has."
  ),
  [SkillType.STEADY_FOOTING]: prices(
    "Counts saves on a rush, dodge, jump, barricade crossing or crowd attack while stalling. Block estimates omit the save against a skull."
  ),
  [SkillType.STRIP_BALL]: prices(
    "Values a push that frees the ball separately from a knockdown. Checks whether the carrier can refuse the push or keep the ball."
  ),
  [SkillType.SURE_HANDS]: prices(
    "Counts the pickup re-roll and protection against Strip Ball."
  ),
  [SkillType.TACKLE]: prices("Counted in dodge and block dice odds."),
  [SkillType.TAUNT]: chooses(
    "Pulls a blocker away from the ball or draws their carrier into more markers. Declines a forced follow-up that would score for them."
  ),
  [SkillType.WRESTLE]: chooses("Decides when to use Wrestle on a block."),
  [SkillType.BIG_HAND]: prices("Counted in pick-up odds."),
  [SkillType.CLAWS]: prices(INJURY),
  [SkillType.DISTURBING_PRESENCE]: prices(PASSING),
  [SkillType.EXTRA_ARMS]: prices("Counted in pick-up and catch odds."),
  [SkillType.FOUL_APPEARANCE]: prices(
    "A roll of 1 cancels the block without dropping either player. Ball & Chain bypasses the roll."
  ),
  [SkillType.HORNS]: prices(
    "Adds one Strength to a Blitz block after the Dauntless roll."
  ),
  [SkillType.IRON_HARD_SKIN]: prices(INJURY),
  [SkillType.MONSTROUS_MOUTH]: chooses(
    "Plans a Chomp against a carrier and counts its protection against Strip Ball."
  ),
  [SkillType.PREHENSILE_TAIL]: prices(DODGE_ODDS),
  [SkillType.TENTACLES]: prices(
    "Counts one grip before a dodge or jump, using both Strengths. A hold ends the activation without a fall or turnover."
  ),
  [SkillType.TWO_HEADS]: prices(DODGE_ODDS),
  [SkillType.VERY_LONG_LEGS]: prices("Counted in jump and interception odds."),
  [SkillType.ACCURATE]: prices(PASSING),
  [SkillType.CANNONEER]: prices(PASSING),
  [SkillType.CLOUD_BURSTER]: prices(
    "Only opponents with Very Long Legs count as possible interceptors."
  ),
  [SkillType.DUMP_OFF]: WEIGHS(
    "the quick pass is likelier to keep the ball than the block"
  ),
  [SkillType.GIVE_AND_GO]: engine(
    "The game permits more movement after the transfer. The initial plan does not value the extra steps."
  ),
  [SkillType.HAIL_MARY_PASS]: chooses(
    "Plans a Hail Mary to a team-mate in the end zone beyond the Range Ruler."
  ),
  [SkillType.LEADER]: prices(
    "Includes the extra team re-roll when available. It does not plan to keep the Leader on the pitch."
  ),
  [SkillType.NERVES_OF_STEEL]: prices(PASSING),
  [SkillType.ON_THE_BALL]: WEIGHS("the run is worth the risk of falling"),
  [SkillType.PASS]: prices(REROLL),
  [SkillType.PUNT]: chooses("Plans punts up the pitch."),
  [SkillType.SAFE_PASS]: prices(
    "Counts a natural 1 as keeping the ball when weighing the outcome of a pass."
  ),
  [SkillType.ARM_BAR]: engine(
    "The game increases the cost of a failed dodge. The route estimate leaves out that injury bonus."
  ),
  [SkillType.BRAWLER]: chooses(
    "Weighs re-rolling a Both Down with Brawler against the dice it has."
  ),
  [SkillType.BREAK_TACKLE]: prices(
    "Applies the available bonus to the first dodge on a route."
  ),
  [SkillType.BULLSEYE]: prices(TEAM_MATE_THROW),
  [SkillType.GRAB]: prices(
    "Avoids pushing an opposing carrier over the goal line. Looks for a square that frees its own carrier."
  ),
  [SkillType.GUARD]: prices("Counted as assists in the block dice odds."),
  [SkillType.JUGGERNAUT]: prices(BLOCK_DICE),
  [SkillType.MIGHTY_BLOW]: prices(INJURY),
  [SkillType.MULTIPLE_BLOCK]: chooses("Plans blocks on two targets."),
  [SkillType.STAND_FIRM]: prices(
    "Treats the player as able to refuse a push unless a blitzing opponent has Juggernaut. The planner normally accepts."
  ),
  [SkillType.STRONG_ARM]: prices(TEAM_MATE_THROW),
  [SkillType.THICK_SKULL]: prices("Counted in foul injury odds."),
  [SkillType.ALWAYS_HUNGRY]: prices(TEAM_MATE_THROW),
  [SkillType.ANIMAL_SAVAGERY]: prices(GATE),
  [SkillType.ANIMOSITY]: prices("Counted in hand-off and pass odds."),
  [SkillType.BALL_AND_CHAIN]: chooses(
    "Plans each square of a swing, weighing hits on opponents against harm to its own side."
  ),
  [SkillType.BLOODLUST]: chooses("Plans feeding and decides its reactions."),
  [SkillType.BOMBARDIER]: chooses(
    "Prices every aim by where the bomb can land, who catches it and the fumble, and throws the best one when it beats his other plans."
  ),
  [SkillType.BONE_HEAD]: prices(GATE),
  [SkillType.BREATHE_FIRE]: replaces(
    "knocking the target down beats the risk of rolling a 1"
  ),
  [SkillType.BREATHE_FIRE_ICE]: ignores(
    "The engine has no rule for it, so it is never offered."
  ),
  [SkillType.CHAINSAW]: replaces(ARMOUR_OR_ONE),
  [SkillType.DECAY]: engine(
    "The game worsens casualties. The coach does not price the extra severity separately."
  ),
  [SkillType.DRUNKARD]: prices("Counted in rush odds."),
  [SkillType.HATRED]: prices(
    "Re-rolls one skull in the block odds against a matching opponent."
  ),
  [SkillType.HYPNOTIC_GAZE]: chooses("Plans a Gaze that helps a team-mate."),
  [SkillType.INSIGNIFICANT]: engine(
    "Limits roster selection. The simulation enforces it when building a lineup."
  ),
  [SkillType.KICK_TEAM_MATE]: chooses("Plans kicks of a team-mate."),
  [SkillType.LONER]: prices("Counted when it weighs a team re-roll."),
  [SkillType.MY_BALL]: prices("A pick-up counts its pace over three turns."),
  [SkillType.NO_BALL]: prices("Never plans for it to carry the ball."),
  [SkillType.PICK_ME_UP]: engine(
    "The game rolls at the end of the opposing turn. The planner does not seek a square near prone team-mates for this skill."
  ),
  [SkillType.PLAGUE_RIDDEN]: engine(
    "The game can add a Lineman after an eligible kill. The planner does not chase that reward."
  ),
  [SkillType.POGO]: chooses(JUMPS),
  [SkillType.PROJECTILE_VOMIT]: replaces(ARMOUR_OR_ONE),
  [SkillType.REALLY_STUPID]: chooses(
    "Counts its roll and moves a team-mate next to it first."
  ),
  [SkillType.REGENERATION]: prices(INJURY),
  [SkillType.RIGHT_STUFF]: chooses("Plans team-mate throws of this player."),
  [SkillType.SECRET_WEAPON]: prices("Counted when it weighs a bribe."),
  [SkillType.STAB]: replaces("the armour roll pays"),
  [SkillType.SQUIG_RAGE]: prices(GATE),
  [SkillType.SQUIG_RESTRAINT]: prices(
    "Skips the Squig Rage test when a standing herder is within three squares."
  ),
  [SkillType.STUNTY]: prices("Counted in dodge and injury odds."),
  [SkillType.SWOOP]: chooses(
    "Picks the Swoop facing when it aims a team-mate throw."
  ),
  [SkillType.TAKE_ROOT]: prices("Plans that move count its roll."),
  [SkillType.THROW_TEAM_MATE]: chooses("Plans team-mate throws."),
  [SkillType.TIMMM_BER]: engine(
    "The game counts open helpers on the stand-up roll. The coach does not plan their support."
  ),
  [SkillType.TITCHY]: prices(DODGE_ODDS),
  [SkillType.TRICKSTER]: chooses(
    "Slips to the offered square if it lowers the risk of falling or losing the ball."
  ),
  [SkillType.UNCHANNELLED_FURY]: prices(GATE),
  [SkillType.UNSTEADY]: engine(
    "The game removes Secure the Ball from the legal actions. Ordinary pickups remain available."
  ),
};
