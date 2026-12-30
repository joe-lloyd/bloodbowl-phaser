use alloc::{format, string::String, vec::Vec};

use super::{Hook, Rule, keywords::matches_keyword};
use crate::skills::trigger::Telling as _;
use crate::{
    events::{SkillOutcome, SkillTriggered},
    game::{Flow, Match, fault},
    ids::PlayerId,
    rules::pitch_squares::free_neighbours,
    skill::Skill,
    skills::contexts::{
        BlockDeclaredContext, BlockDiceRolledContext, BlockResultContext, DiceReroll,
    },
    square::Square,
    state::{
        player::Player,
        questions::ReactionQuestion,
        words::{BlockFace, Stat, Status},
    },
};

const MOST_A_D6_SHOWS: i32 = 6;
const SABOTAGE_WORKS: i32 = 4;

pub(crate) const BLOCK_DECLARED: Hook<BlockDeclaredContext> = Hook(&[
    (Skill::Horns, Rule::Reads(horns)),
    (Skill::Dauntless, Rule::Acts(dauntless)),
    (Skill::FoulAppearance, Rule::Acts(foul_appearance)),
    (Skill::Trickster, Rule::Acts(trickster)),
]);

pub(crate) const BLOCK_DICE_ROLLED: Hook<BlockDiceRolledContext> =
    Hook(&[(Skill::Hatred, Rule::Acts(hatred))]);

pub(crate) const BLOCK_RESULT: Hook<BlockResultContext> = Hook(&[
    (Skill::Block, Rule::Reads(block)),
    (Skill::Dodge, Rule::Reads(dodge)),
    (Skill::Wrestle, Rule::Acts(wrestle)),
    (Skill::Juggernaut, Rule::Reads(juggernaut)),
    (Skill::Saboteur, Rule::Acts(saboteur)),
]);

fn horns(_: &Match, ctx: &mut BlockDeclaredContext, holder: &Player) {
    if holder.id == ctx.attacker && ctx.is_blitz {
        ctx.attacker_strength += 1;
        ctx.triggers.tell(
            holder.id,
            Skill::Horns,
            "Horns: +1 Strength on the Blitz block",
        );
    }
}

fn dauntless(m: &mut Match, ctx: &mut BlockDeclaredContext, holder: PlayerId) -> Flow {
    let (attacker, theirs) = (
        m.player(holder)?,
        m.player(ctx.defender)?.stats.get(Stat::St),
    );
    let ours = attacker.stats.get(Stat::St);
    if holder != ctx.attacker || theirs <= ours {
        return Ok(());
    }
    if theirs >= MOST_A_D6_SHOWS {
        let effect = format!(
            "Dauntless: a D6 never goes above {MOST_A_D6_SHOWS}, so it cannot match Strength {theirs}"
        );
        ctx.triggers.push(
            SkillTriggered::of(holder, Skill::Dauntless, effect).ending(SkillOutcome::Failed),
        );
        return Ok(());
    }
    let (reason, team) = (format!("Dauntless ({})", attacker.name()), attacker.team);
    if m.roll_d6(&reason, Some(team))? + ours > theirs {
        ctx.attacker_strength += theirs - ours;
        let effect = format!("Dauntless: matches Strength {theirs}");
        ctx.triggers.push(
            SkillTriggered::of(holder, Skill::Dauntless, effect).ending(SkillOutcome::Passed),
        );
    }
    Ok(())
}

fn foul_appearance(m: &mut Match, ctx: &mut BlockDeclaredContext, holder: PlayerId) -> Flow {
    if holder != ctx.defender || ctx.is_ball_and_chain {
        return Ok(());
    }
    let attacker = m.player(ctx.attacker)?;
    let (reason, team) = (
        format!("Foul Appearance ({})", attacker.name()),
        attacker.team,
    );
    if m.roll_d6(&reason, Some(team))? == 1 {
        ctx.cancelled = true;
        ctx.triggers.push(SkillTriggered::used(
            holder,
            Skill::FoulAppearance,
            "Foul Appearance: the block is cancelled",
        ));
    }
    Ok(())
}

fn trickster_square(m: &Match, attacker: PlayerId) -> Option<Square> {
    let beside = m.find(attacker)?.at?;
    let free = free_neighbours(&m.format, beside, |square| m.player_at(square).is_some());
    free.into_iter().min_by_key(|square| (square.y, square.x))
}

fn trickster(m: &mut Match, ctx: &mut BlockDeclaredContext, holder: PlayerId) -> Flow {
    if holder != ctx.defender || ctx.cancelled {
        return Ok(());
    }
    let Some(square) = trickster_square(m, ctx.attacker) else {
        return Ok(());
    };
    let player = m.player(holder)?;
    let prompt = format!(
        "{} is being blocked — use Trickster to slip to another square?",
        player.name()
    );
    let question = ReactionQuestion {
        opponent: Some(ctx.attacker),
        square: Some(square),
        ..ReactionQuestion::of(player, Skill::Trickster, prompt)
    };
    if m.accepts(question)? {
        ctx.relocate_defender_to = Some(square);
        ctx.triggers.tell(
            holder,
            Skill::Trickster,
            format!(
                "Trickster: slips to ({}, {}) before the dice are counted",
                square.x, square.y
            ),
        );
    }
    Ok(())
}

fn faces(ctx: &BlockDiceRolledContext) -> Vec<BlockFace> {
    ctx.results.iter().map(|die| die.0).collect()
}

fn hatred_prompt(m: &Match, ctx: &BlockDiceRolledContext) -> Flow<Option<String>> {
    let (attacker, defender) = (m.player(ctx.attacker)?, m.player(ctx.defender)?);
    let has_skull = ctx.results.iter().any(|die| die.0 == BlockFace::Skull);
    let does_hate =
        has_skull && matches_keyword(defender, attacker.skills.parameter(Skill::Hatred));
    Ok(does_hate.then(|| {
        format!(
            "{} hates {}'s kind — re-roll a Player Down?",
            attacker.name(),
            defender.name()
        )
    }))
}

fn hatred(m: &mut Match, ctx: &mut BlockDiceRolledContext, holder: PlayerId) -> Flow {
    if holder != ctx.attacker {
        return Ok(());
    }
    let Some(prompt) = hatred_prompt(m, ctx)? else {
        return Ok(());
    };
    let player = m.player(holder)?;
    let team = player.team;
    if !m.accepts(ReactionQuestion::of(player, Skill::Hatred, prompt))? {
        return Ok(());
    }
    let before = faces(ctx);
    let Some(&rolled) = m.roll_block_dice(1, Some(team))?.first() else {
        return fault("Block dice roll returned no result");
    };
    if let Some(skull) = ctx.results.iter_mut().find(|die| die.0 == BlockFace::Skull) {
        *skull = rolled;
    }
    let after = faces(ctx);
    ctx.rerolls.push(DiceReroll {
        skill: Skill::Hatred.word().into(),
        before,
        after,
    });
    ctx.triggers
        .tell(holder, Skill::Hatred, "Hatred: re-rolled a Player Down");
    Ok(())
}

fn block(_: &Match, ctx: &mut BlockResultContext, holder: &Player) {
    if ctx.result != BlockFace::BothDown || ctx.placed_prone {
        return;
    }
    if holder.id == ctx.attacker && ctx.attacker_knocked_down {
        ctx.attacker_knocked_down = false;
    } else if holder.id == ctx.defender && ctx.defender_knocked_down {
        ctx.defender_knocked_down = false;
    } else {
        return;
    }
    ctx.triggers.push(SkillTriggered::used(
        holder.id,
        Skill::Block,
        "Block: stays up on Both Down",
    ));
}

fn dodge(m: &Match, ctx: &mut BlockResultContext, holder: &Player) {
    let does_stumble =
        ctx.result == BlockFace::PowDodge && holder.id == ctx.defender && ctx.defender_knocked_down;
    if does_stumble
        && !m
            .find(ctx.attacker)
            .is_some_and(|attacker| attacker.has(Skill::Tackle))
    {
        ctx.defender_knocked_down = false;
        ctx.triggers.push(SkillTriggered::used(
            holder.id,
            Skill::Dodge,
            "Dodge: Defender Stumbles becomes a push",
        ));
    }
}

fn may_wrestle(ctx: &BlockResultContext, holder: PlayerId) -> bool {
    ctx.result == BlockFace::BothDown
        && !ctx.placed_prone
        && (holder == ctx.attacker || (holder == ctx.defender && !ctx.suppress_reactions))
}

fn wrestle(m: &mut Match, ctx: &mut BlockResultContext, holder: PlayerId) -> Flow {
    if !may_wrestle(ctx, holder) {
        return Ok(());
    }
    let player = m.player(holder)?;
    let prompt = format!(
        "Use {}'s Wrestle to place both players prone (no armour rolls)?",
        player.name()
    );
    let question = ReactionQuestion {
        opponent: Some(if holder == ctx.attacker {
            ctx.defender
        } else {
            ctx.attacker
        }),
        ..ReactionQuestion::of(player, Skill::Wrestle, prompt)
    };
    if m.accepts(question)? {
        ctx.attacker_knocked_down = true;
        ctx.defender_knocked_down = true;
        ctx.placed_prone = true;
        ctx.triggers.push(SkillTriggered::used(
            holder,
            Skill::Wrestle,
            "Wrestle: both players placed prone, no armour rolls",
        ));
    }
    Ok(())
}

fn juggernaut(_: &Match, ctx: &mut BlockResultContext, holder: &Player) {
    if holder.id != ctx.attacker || !ctx.is_blitz {
        return;
    }
    ctx.suppress_reactions = true;
    if ctx.result == BlockFace::BothDown {
        ctx.treat_as_push = true;
        ctx.triggers.push(SkillTriggered::used(
            holder.id,
            Skill::Juggernaut,
            "Juggernaut: Both Down treated as a Push Back",
        ));
    }
}

fn saboteur(m: &mut Match, ctx: &mut BlockResultContext, holder: PlayerId) -> Flow {
    let is_rolled_for = ctx.defender_knocked_down && ctx.result != BlockFace::BothDown;
    if holder != ctx.defender || !is_rolled_for {
        return Ok(());
    }
    let reason = format!("Saboteur ({})", m.player(holder)?.name());
    if m.roll_d6(&reason, None)? < SABOTAGE_WORKS {
        return Ok(());
    }
    let player = m.player_mut(holder)?;
    player.status = Status::Ko;
    player.at = None;
    ctx.defender_knocked_down = false;
    ctx.attacker_knocked_down = true;
    ctx.saboteur_exploded = true;
    ctx.triggers.tell(
        holder,
        Skill::Saboteur,
        "Saboteur: weapon explodes, Knocking Down the blocker and KO'ing the Saboteur",
    );
    Ok(())
}
