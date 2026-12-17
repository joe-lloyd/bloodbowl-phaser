import type { Career, Result } from "../../boundary/career";
import type { Cue, Pose } from "../../boundary/direction";
import type { Scene } from "./story";
import { directions } from "./performance";
import { lostRecruit } from "./week";
import { entry } from "./squad";
import { cup, lastFixture, tourPlan, type TourFixture } from "./tour";

const coach = -1;
const ash = 14;
const kit = 9;
const alf = 12;
const minn = 13;
const wick = 8;
const venn = 6;
const ref = 11;
const pip = 5;
const nell = 7;

type Beat = Scene["words"][number];
type Line = [speaker: number, text: string, pose?: Pose, replies?: Cue["answers"]];

export function options([first, yes]: [string, string], [second, no]: [string, string]): Cue["answers"] {
  return [{ label: first, reaction: yes, tone: "hop", mood: "fired" }, { label: second, reaction: no, tone: "sink", mood: "quiet" }];
}

const draws: Line[] = [
  [ash, "All that running and neither side scored. Can we at least keep the ball?", "lean"],
  [ash, "We held them! Look, the toll man’s giving us our money back.", "fired"],
  [ash, "The ball didn’t get through. The book did. Is there a column for that?", "sink"],
  [ash, "We get beds! I’m having the one by the fire.", "fired"],
  [ash, "I’ve never seen a game end with fourteen players trying to get their boots back.", "hop"],
  [ash, "I could see the line. I just couldn’t feel the ball anymore.", "quiet"],
  [ash, "Did you see the scouts shut their notebooks? First time I’ve liked that sound.", "fired"],
  [ash, "They never got through. I saw the ref reach the steps with my own eyes.", "nod"],
  [ash, "No score. Can we sign the one who stopped us?", "lean"],
  [ash, "One bell down and Crown haven’t scored! You hear our lot singing?", "fired"],
  [ash, "I thought we’d done it. One more bell, Coach.", "quiet"],
];

const wins = [
  "I’m keeping the ticket. I’ve never been out of Low Ward with my own seat before.",
  "That toll man owes us change. I want to be there when we ask for it.",
  "We got the book across! Ink didn’t run a bit.",
  "Stole a goal off the Snowcaps! I’ll take the bed nearest the fire.",
  "We got our boots back! Two of them still have feet in.",
  "I saw the flag move. That’s how I knew we’d crossed the line.",
  "Their scouts wrote down our whole team. I made them spell Minn right.",
  "The ref got out while they were fishing the ball out of the net.",
  "Did you see the kids copying our run? They’ll be using it against us next spring.",
  "We were supposed to be defending! Look at Venn’s face!",
  "Hear that? The people right up in the roof are stamping their feet.",
];

const defeats = [
  "How much of the fare are we short? I’ve still got my trial money.",
  "They charged us for the ball as well. We brought that ball.",
  "The copies got through. I’d have liked a goal to go with them.",
  "We’re sleeping outside. I’ll take first watch.",
  "Let them keep the boots. I think one of mine bit me.",
  "I followed the wrong set of footprints. They were mine from the warm-up.",
  "I hate the way those scouts clap when they’ve proved a point.",
  "They scored, but the ref’s safe. We did get him there, Coach.",
  "That kid who scored? Venn turned them down three times.",
  "First bell to Crown. Two left. I’m counting.",
  "Don’t let anybody look up at the clock. We’ve still got one drive.",
];

function debrief(run: Career): Line {
  const result = entry(run.results, run.results.length - 1);
  const loss = result.dead[0];
  if (loss) return [ash, "I keep getting to six and starting again. Can I sit with you when you write to " + loss.name + "’s family?", "quiet"];
  if (result.hurt.includes(1) && !result.standIns?.includes(1))
    return [ash, "Doc says I’m out for a drive. Can I still call the plays from here?", "quiet"];
  if (result.hurt.length > 0) return [ash, "I’ll take the kit to the infirmary. They hate waking up with nothing of theirs in the room.", "quiet"];
  return afterWhistle(result, run.results.length - 8, result.turns === lastFixture(run)?.turns);
}

function afterWhistle(result: Result, index: number, lastTurn: boolean): Line {
  if (result.side === "draw") return entry(draws, index);
  if (result.side === "them") return [ash, entry(defeats, index), "quiet"];
  const scorer = result.scorer === "Ash" ? "I scored!" : (result.scorer || "We") + " got across!";
  const shout = lastTurn ? "On the last turn!" : scorer;
  return [ash, shout + " " + entry(wins, index), lastTurn || result.scorer === "Ash" ? "fired" : "hop"];
}

function conversation(place: number, visitor: number, ...lines: Line[]): Beat[] {
  const cast = [coach, visitor, ash];
  return lines.map(([speaker, text, pose, replies]) => ({
    place, cast, onStage: cast, speaker, text, replies, alias: undefined,
    ...directions(pose ? { [speaker]: pose } : {}),
  }));
}

function trust(results: Result[]) {
  return results.slice(7, 16).filter(r => r.choice === 0).length >= 5;
}

const scenes = [
  (run: Career) => {
    const guest = lostRecruit(run, 4) ? minn : pip;
    return conversation(4, guest,
      [guest, "Eight clubs qualified for the winter road. The league’s printed seven tickets."],
      [coach, "Let me guess which one’s missing."],
      [ash, "Ours. They’ve got a toll booth where the goal line was.", "quiet"],
      [guest, "Stop the collectors and they waive the fee. Lovely little local custom."],
      [coach, "How long have they had it?"],
      [guest, "Since I told them we were skint.", "hop"]);
  },
  (run: Career) => {
    const guest = lostRecruit(run, 5) ? minn : wick;
    return conversation(2, guest,
      [guest, "I pinched the toll book. Look who’s been buying the spare places.", "lean"],
      [coach, "Venn. He bought my trial, too."],
      [ash, "My brother spent his whole summer saving up for one of those.", "quiet",
        options(["Let’s show him the book.", "Good. He’s got a list of names longer than my arm."], ["Keep him out of this.", "That’s what I told him last summer."])],
      [guest, "Get me past the Ink Eaters. I’ll make a copy for every club on the winter road."]);
  },
  (run: Career) => {
    const guest = lostRecruit(run, 7) ? minn : nell;
    return conversation(8, guest,
      [guest, "Missing ticket sorted. We came up in the luggage van. Lovely views through the keyhole."],
      [ash, "The Snowcaps say we can sleep indoors if we stop them scoring.", "startle"],
      [coach, "Where do we sleep if they score?"],
      [guest, "See that big white hill? That’s the other team’s blankets.", "sink"]);
  },
  () => conversation(8, minn,
    [minn, "The Wake have challenged us in the high street. They’re wearing our boots."],
    [coach, "How did seven dead men get into our room?"],
    [minn, "They went through the floor. We’ve got one pair left. My size.", "hop"],
    [ash, "You swore you’d share.", "lean"],
    [minn, "I am sharing. You can have the left one."]),
  () => conversation(8, alf,
    [alf, "Letter from Crown. They’ll pay for the rest of the tour if Ash signs tonight."],
    [ash, "It’s more than Mum makes in a year. They even sent a pen.", "quiet",
      options(["What do you want?", "Two turns with the ball. I want to know what I’m worth."], ["You should take it.", "I was hoping you’d ask me to stay."])],
    [coach, "Read the bit under your thumb."],
    [ash, "‘Appearance in a match is at the sole discretion of Coach Venn.’", "sink"],
    [coach, "Six years, Ash. That’s what that sentence cost me."]),
  () => conversation(7, kit,
    [kit, "Dad sent me to collect the contract. Said you’d be back on the coast by now."],
    [ash, "Here. I’ve made a change.", "fired"],
    [kit, "You’ve drawn a picture of his head on a spike.", "quiet"],
    [coach, "It’s a weather vane."],
    [kit, "Can I keep it? He’s sent the scouts down to try and embarrass you.", "hop"]),
  () => conversation(2, ref,
    [ref, "I’ll testify about the places. I’d prefer to arrive under my own steam this time."],
    [coach, "Venn put a team across the only way out."],
    [ash, "The other coaches have copies. Why does it have to be him?", "quiet"],
    [ref, "My signature’s on the receipts. I’ve had a long time in a sack to think about that.", "sink"],
    [coach, "Keep them out until he gets to the hearing."]),
  () => conversation(0, kit,
    [kit, "They’ve ordered an open trial. Every kid whose name was crossed off gets ten minutes."],
    [coach, "That’s the whole opposite team."],
    [kit, "Including me. I asked them to strike out my old result.", "quiet",
      options(["Earn it this time.", "I will. Save me a place opposite you at the Cup."], ["What did your dad say?", "He hasn’t called me Kit since."])],
    [ash, "Then show them what a real trial looks like, Coach.", "fired"]),
  (run: Career) => conversation(9, venn,
    [venn, "The league took away my selection book. Now I have to watch every damned trial."],
    [coach, "And the Cup?"],
    [venn, "The wronged clubs picked you to play us for it. Three bells. Most touchdowns wins. Even score, we share.", "lean"],
    [ash, trust(run.results) ? "You’ve let me call more plays than you’ve kept. Let me read Kit’s run." : "You’ve kept most of the calls. Just this once, let me read Kit’s run.", "quiet"],
    [venn, "My son earned his place. See if you can stop him."]),
  (run: Career) => conversation(9, kit,
    [kit, run.results[16]?.scorer === "Kit Venn" ? "My first Cup goal. I thought I’d look for Dad. I looked for you." : "I heard you calling my name. For a second I nearly passed it to you.", "quiet"],
    [coach, run.results[0]?.number === 2 && run.results[0].side === "us" ? "You still owe me for that first one." : "I’d have caught it, too."],
    [kit, "Mum’s in the front row. She’s brought two cakes.", "fired"],
    [ash, "Then we’d better give her a reason to cut ours."]),
  (run: Career) => conversation(9, alf,
    [alf, "Last bell. Two turns. Look inside your coat."],
    [coach, "That’s the name you picked off my shirt."],
    [alf, "Told you it’d take three turns. Never got the third.", "nod"],
    [ash, run.results[17]?.choice === 0 ? "You gave me the last call. I’m giving this one back." : "I’ve washed the arrows off. Tell me where you want us.", "quiet"],
    [coach, "No arrows. Look up. Count them in."],
    [ash, "One! Two! Three! Four! Five! Six! Seven!", "fired"]),
];

export function road(run: Career, game: TourFixture): Scene {
  const words = entry(scenes, run.results.length - 8)(run);
  const [speaker, text, pose] = debrief(run);
  const opening = entry(words, 0);
  words.unshift({ ...opening, speaker, text, ...directions(pose ? { [speaker]: pose } : {}) });
  const { task, answers } = tourPlan(run, game);
  return { title: game.title, words, task, answers };
}

function podium(margin: number): [string, string] {
  if (margin === 0) return ["Cup shared", "We get the Cup on weekdays. Kit gets it at weekends."];
  if (margin > 0) return ["Cup winners", "It’s heavier than I thought. Come and lift it with me."];
  return ["Runners-up", "I practised lifting it. In the mirror. Every night."];
}

export function ending(run: Career): Scene {
  const { home, away, score } = cup(run.results);
  const [result, line] = podium(home - away);
  const lost = run.results.flatMap(r => r.dead.map(d => d.name));
  return {
    title: "V · The next trial", answers: [], task: result + " · " + score,
    words: [
      ...conversation(9, kit,
        [ash, line, home > away ? "fired" : "quiet"],
        [kit, "Mum says the cakes won’t keep. She’s cut eight slices.", "nod"],
        [coach, lost.length > 0 ? "Leave a slice for " + entry(lost, 0) + ". I’ll take it home." : "Seven players and a coach. She counted right."]),
      ...conversation(0, alf,
        [alf, "Spring trials. One place left. There’s a kid outside who’s been sitting on that bench since dawn."],
        [ash, trust(run.results) ? "I’ve run enough plays. You mind if I run the trial?" : "I’ve watched you run this team. Can I have a go?", "lean"],
        [coach, "You’ve got the whistle."],
        [ash, "Hey! You on the bench! Ball’s yours. Show me what you see.", "fired"]),
    ],
  };
}
