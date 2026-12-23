# Which setups are good, and who stands where?

`collect.ts` plays planner self-play games in which every setup is mixed up:
players are shuffled between a formation's squares and up to four of them move
to another legal square. It records who stood where and what each drive scored.
`fit.py` fits every trait and position at once, `ideas.py` tests each setup idea
on its own, and `rules.py` fits a short list of rules together. `show.ts` draws
every formation with a team's players assigned and moved. The computer picks only
from the short lists in `src/simulation/ai/setupChoice.ts`.

```sh
foreman run sim --bring sim-results/setups -- scripts/coach/setup-study/collect.sh 4500 0 sevens sevens sevens sevens
uv run --with numpy python scripts/coach/setup-study/rules.py 'sim-results/setups/sevens-*.jsonl'
pnpm exec tsx scripts/coach/setup-study/show.ts sevens Goblin "Black Orc"
```

`collect.sh` takes the seconds to play, the first game number and one game type
per process. The Python scripts need numpy.

## What it found, 23 December 2026

6,304 Sevens games gave 15,677 kicking and 14,506 receiving setups. Values are
touchdowns a drive, after the two teams' traits and the clock. The Big Guy and
pace figures come from `ideas.py`, and the line and Wide Zone figures from
`rules.py`, where the Big Guy and pace effects keep their sign but shrink.

- **No single position by trait stood clear of noise.** Setups move a drive by a
  few hundredths of a touchdown, so a large fitted table would hold mostly
  noise. The code uses a few rules instead.
- **Big Guys go forward.** Each square a player with ST 5 or more stood behind
  the line cost 0.007 kicking (z −1.7) and 0.009 receiving (z −2.2).
- **Slow players go forward.** Each square back cost 0.002 for each point of
  pace a player gave up to the team's average when kicking (z −1.9).
- **Big Guys stand in the centre when receiving.** Off centre cost 0.033
  (z −2.6).
- **Kick with a full line.** Seven on the line was worth 0.073 ± 0.043 over
  average. No other count differed from it clearly.
- **Kicking flankers use the inner square of the Wide Zone.** A player there
  gained 0.024 (z +2.3) and the touchline square gave that back (z −2.4).
- **The rival's setup does not matter.** Facing strength with strength, avoiding
  it, and filling the gaps in front of it all came out level in a one-off test, so
  the receiving coach does not react to the kicking setup.
- **Stronger players stand nearer the centre.** The study did not measure this.
  It only breaks ties, so two Trolls do not end up together on one flank.

## Which formations to use

With players assigned and moved by those rules, each formation played against
the coach before the change, on 7,001 fresh Sevens games and 4,389 in the other
three game types. This is the difference in touchdowns a drive, ± 0.024:

| Kicking | Difference | Receiving | Difference |
| --- | --- | --- | --- |
| Press | +0.018 | Balanced | +0.021 |
| Blitz line | +0.012 | Wedge | +0.008 |
| Balanced | −0.002 | Bunker | +0.003 |
| Spread | −0.009 | Spread | −0.002 |
| Screen | −0.011 | Full line | −0.007 |
| Bunker | −0.012 | Flank | −0.008 |

In Sevens alone the Blitz line gained 0.039 ± 0.030. The Press and the Blitz line
were also the best two in the [trait study](../trait-weights/README.md), and the
Full line was its best receiving setup, so the coach keeps it beside Balanced
and the Wedge.

## The shipped setups against the old ones

Both choices then played each other on 11,848 fresh games over the four game
types, about 20,000 drives a side. Kicking gained 0.007 ± 0.014 touchdowns a
drive and receiving 0.004 ± 0.014, so overall the change is level or slightly
better, and no game type lost. Teams that can hold a Troll or an Ogre gained the
most when kicking: 0.033 ± 0.029. That split was made after the run, so read it
as support for the rule, not as proof. These games came before the rule that keeps
stronger players nearer the centre.

## Keeping valuable, fragile players off the front

The Blitz line put all seven on the line, so a team's best runners had no
protected square. A rule that costs an expensive, low-armour player worth for
standing within two squares of the line was then played at three strengths, over
58,802 setups in the four game types. Values are per drive, in thousands of gold:

| Kicking | Off | 4, shipped | 10 |
| --- | --- | --- | --- |
| Value hit in the rival's first turn | 38.1 | −3.4 ± 2.0 | −2.9 ± 2.0 |
| Own value out of the drive | 64.8 | −2.0 ± 2.5 | −3.3 ± 2.5 |
| Touchdowns | −0.081 | −0.007 ± 0.019 | −0.002 ± 0.019 |

- **It helps when kicking.** In Sevens a fragile, expensive player on the line was
  hit in the rival's first turn 3.8% of the time, against 1.2% two squares back.
  In Street Bowl, where the lines touch, it was 29.9% against 5.4%.
- **Strength 4 ships.** It took value lost down in all four game types. That total
  is not clear of noise. Strength 10 cost 0.060 ± 0.050 touchdowns a drive in
  Gutter Bowl.
- **It does nothing when receiving,** where the team moves first, so the rule is
  for kicking only.
- **It must not decide who plays.** In the trial it left a pricier player on the
  bench in 6 of 168 kicking boards. The shipped rule gives that worth back when
  picking the seven, so it only moves players.
