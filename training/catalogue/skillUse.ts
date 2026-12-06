import { SkillType } from "../../src/types/Skills";

type SkillUse = "chooses" | "prices" | "engine" | "ignores";

interface CoachUse {
  use: SkillUse;
  note: string;
}

const chooses = (note: string): CoachUse => ({ use: "chooses", note });
const prices = (note: string): CoachUse => ({ use: "prices", note });
const ignores = (note: string): CoachUse => ({ use: "ignores", note });
const ENGINE: CoachUse = {
  use: "engine",
  note: "The rules apply it. The coach's odds leave it out.",
};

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
const ACCEPTS = "A reaction it always accepts without weighing it.";
const WEIGHS = (when: string) => chooses(`Weighs the reaction: ${when}.`);

export const SKILL_USE: Record<SkillType, CoachUse> = {
  [SkillType.CATCH]: prices(REROLL),
  [SkillType.DEFENSIVE]: prices("Cancels assists in the block dice odds."),
  [SkillType.DIVING_CATCH]: prices(PASSING),
  [SkillType.DIVING_TACKLE]: ENGINE,
  [SkillType.DODGE]: prices(REROLL),
  [SkillType.HIT_AND_RUN]: WEIGHS(
    "it steps away when the new square is worth more"
  ),
  [SkillType.JUMP_UP]: prices("Counted in the cost of standing up."),
  [SkillType.LEAP]: chooses(JUMPS),
  [SkillType.SAFE_PAIR_OF_HANDS]: ENGINE,
  [SkillType.SIDESTEP]: prices("Counted when it picks push squares."),
  [SkillType.SPRINT]: prices("Allows a third rush on routes."),
  [SkillType.SURE_FEET]: prices(REROLL),
  [SkillType.DIRTY_PLAYER]: prices(INJURY),
  [SkillType.EYE_GOUGE]: ENGINE,
  [SkillType.FUMBLEROOSKI]: chooses(
    "Plans dropping the ball for a team-mate to pick up, or to leave it where it can pick it up again."
  ),
  [SkillType.LETHAL_FLIGHT]: ENGINE,
  [SkillType.LONE_FOULER]: prices(REROLL),
  [SkillType.PILE_DRIVER]: WEIGHS("the free foul beats lying prone"),
  [SkillType.PUT_THE_BOOT_IN]: ENGINE,
  [SkillType.QUICK_FOUL]: ENGINE,
  [SkillType.SABOTEUR]: ENGINE,
  [SkillType.SHADOWING]: WEIGHS(
    "it follows when the mover's square is worth more"
  ),
  [SkillType.SNEAKY_GIT]: prices("Counted in the chance of being sent off."),
  [SkillType.VIOLENT_INNOVATOR]: ENGINE,
  [SkillType.BLOCK]: prices(BLOCK_DICE),
  [SkillType.DAUNTLESS]: ENGINE,
  [SkillType.FEND]: ENGINE,
  [SkillType.FRENZY]: ENGINE,
  [SkillType.KICK]: ignores(ACCEPTS),
  [SkillType.PRO]: chooses(
    "Weighs a Pro re-roll of one block die against the dice it has."
  ),
  [SkillType.STEADY_FOOTING]: prices(
    "Counted in the crowd's hit on a stalling carrier."
  ),
  [SkillType.STRIP_BALL]: ENGINE,
  [SkillType.SURE_HANDS]: prices(REROLL),
  [SkillType.TACKLE]: prices("Counted in dodge and block dice odds."),
  [SkillType.TAUNT]: ENGINE,
  [SkillType.WRESTLE]: chooses("Decides when to use Wrestle on a block."),
  [SkillType.BIG_HAND]: prices("Counted in pick-up odds."),
  [SkillType.CLAWS]: prices(INJURY),
  [SkillType.DISTURBING_PRESENCE]: prices(PASSING),
  [SkillType.EXTRA_ARMS]: prices("Counted in pick-up and catch odds."),
  [SkillType.FOUL_APPEARANCE]: ENGINE,
  [SkillType.HORNS]: ENGINE,
  [SkillType.IRON_HARD_SKIN]: prices(INJURY),
  [SkillType.MONSTROUS_MOUTH]: replaces("the target carries the ball"),
  [SkillType.PREHENSILE_TAIL]: prices(DODGE_ODDS),
  [SkillType.TENTACLES]: ENGINE,
  [SkillType.TWO_HEADS]: prices(DODGE_ODDS),
  [SkillType.VERY_LONG_LEGS]: prices("Counted in jump and interception odds."),
  [SkillType.ACCURATE]: prices(PASSING),
  [SkillType.CANNONEER]: prices(PASSING),
  [SkillType.CLOUD_BURSTER]: ENGINE,
  [SkillType.DUMP_OFF]: WEIGHS(
    "the quick pass is likelier to keep the ball than the block"
  ),
  [SkillType.GIVE_AND_GO]: ENGINE,
  [SkillType.HAIL_MARY_PASS]: chooses(
    "Plans a Hail Mary to a team-mate in the end zone beyond the Range Ruler."
  ),
  [SkillType.LEADER]: ENGINE,
  [SkillType.NERVES_OF_STEEL]: prices(PASSING),
  [SkillType.ON_THE_BALL]: WEIGHS("the run is worth the risk of falling"),
  [SkillType.PASS]: prices(REROLL),
  [SkillType.PUNT]: chooses("Plans punts up the pitch."),
  [SkillType.SAFE_PASS]: ENGINE,
  [SkillType.ARM_BAR]: ENGINE,
  [SkillType.BRAWLER]: chooses(
    "Weighs re-rolling a Both Down with Brawler against the dice it has."
  ),
  [SkillType.BREAK_TACKLE]: prices(DODGE_ODDS),
  [SkillType.BULLSEYE]: prices(TEAM_MATE_THROW),
  [SkillType.GRAB]: prices("Counted when it picks push squares."),
  [SkillType.GUARD]: prices("Counted as assists in the block dice odds."),
  [SkillType.JUGGERNAUT]: prices(BLOCK_DICE),
  [SkillType.MIGHTY_BLOW]: prices(INJURY),
  [SkillType.MULTIPLE_BLOCK]: chooses("Plans blocks on two targets."),
  [SkillType.STAND_FIRM]: prices(BLOCK_DICE),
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
  [SkillType.DECAY]: ENGINE,
  [SkillType.DRUNKARD]: prices("Counted in rush odds."),
  [SkillType.HATRED]: ENGINE,
  [SkillType.HYPNOTIC_GAZE]: chooses("Plans a Gaze that helps a team-mate."),
  [SkillType.INSIGNIFICANT]: ENGINE,
  [SkillType.KICK_TEAM_MATE]: chooses("Plans kicks of a team-mate."),
  [SkillType.LONER]: prices("Counted when it weighs a team re-roll."),
  [SkillType.MY_BALL]: prices("A pick-up counts its pace over three turns."),
  [SkillType.NO_BALL]: prices("Never plans for it to carry the ball."),
  [SkillType.PICK_ME_UP]: ENGINE,
  [SkillType.PLAGUE_RIDDEN]: ENGINE,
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
  [SkillType.SQUIG_RESTRAINT]: ENGINE,
  [SkillType.STUNTY]: prices("Counted in dodge and injury odds."),
  [SkillType.SWOOP]: chooses(
    "Picks the Swoop facing when it aims a team-mate throw."
  ),
  [SkillType.TAKE_ROOT]: prices("Plans that move count its roll."),
  [SkillType.THROW_TEAM_MATE]: chooses("Plans team-mate throws."),
  [SkillType.TIMMM_BER]: ENGINE,
  [SkillType.TITCHY]: prices(DODGE_ODDS),
  [SkillType.TRICKSTER]: ENGINE,
  [SkillType.UNCHANNELLED_FURY]: prices(GATE),
  [SkillType.UNSTEADY]: ENGINE,
};
