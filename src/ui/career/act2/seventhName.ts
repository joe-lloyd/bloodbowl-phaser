import type { ActTwo } from "../../../boundary/careerActTwo";
import { exchange, me, type Line, type Scene } from "../story";
import type { Choice } from "./choices";
import { alf, bess, ida, mercy, portraits, ref, sid, tallow, vennKit, venn, walter } from "./portraits";

const [trial, penny, basin, pitch] = [0, 1, 2, 3];
const { ash, brass, kit, minn, tam } = portraits;

function scene(title: string, words: Scene["words"]): Scene {
  return { title, words, task: "", answers: [] };
}

function walkout({ flags }: ActTwo): Line[] {
  if (flags.brass === "left") return [
    [ash, "Brass is outside. He’s brought half their front row out with him.", { [brass]: "off", [ash]: "nod" }],
    [me, "What does he want?", { [brass]: "off" }],
    [ash, "To know if there’s a shirt. I said when there is, there’s a trial. Same as anybody.", { [brass]: "off", [ash]: "lean" }],
  ];
  return [
    [brass, "Venn sent for me. One match, name my price.", { [ash]: "off", [brass]: "lean" }],
    [me, "What did you say?", { [ash]: "off" }],
    [brass, "I said I was busy. Then I came in here and sat down, so it’d be true.", { [ash]: "off", [brass]: "nod" }],
  ];
}

export function seventhName(two: ActTwo) {
  return scene("The seventh name", [
    ...exchange(pitch, [mercy, venn, ref],
      [mercy, "It’s Friday. Nobody’s renewed. I’d like my money, please.", { [ref]: "off", [mercy]: "nod" }],
      [venn, "Take the Lamplighters. They’re a very good side.", { [ref]: "off", [venn]: "lean" }],
      [mercy, "I don’t follow it. I’ll have this box, and the carriage, and the wage tin.", { [ref]: "off", [mercy]: "lean" }],
      [venn, "What am I meant to play with on Sunday?", { [ref]: "off", [venn]: "startle" }],
      [mercy, "I thought you were a coach.", { [ref]: "off", [mercy]: "nod" }],
    ),
    ...exchange(penny, [me, walter, ida],
      [walter, "He sent me a cheque with nothing filled in. I’ve sent it back, and a note to say sorry for the trouble.", { [ida]: "off", [walter]: "nod" }],
      [ida, "Kit had a pen from him. For signing with. He’s sent that back as well. I’d have kept the pen.", { [ida]: "sink" }],
    ),
    ...exchange(penny, [me, brass, ash], ...walkout(two)),
    ...exchange(pitch, [venn, sid, ref],
      [sid, "Six seasons’ bench money. I’ve written it all down. Pay me that and I’ll play.", { [ref]: "off", [sid]: "nod" }],
      [venn, "That’s everything in my pockets.", { [ref]: "off", [venn]: "sink" }],
      [sid, "I know. I’ve been counting it with you. That’s me, then, and five who want to see what happens.", { [ref]: "off", [sid]: "lean" }],
      [ref, "The rule’s seven. You can have a journeyman free. I’ve asked the queue. They’d sooner queue.", { [ref]: "sink" }],
      [ref, "There is one more name on your sheet. It’s registered. You’ve been claiming his bus fare.", { [ref]: "nod" }],
      [venn, "Who?", { [venn]: "startle" }],
      [ref, "You.", { [ref]: "nod" }],
    ),
  ]);
}

export const teamSheet: Choice = {
  ask: () => scene("The last team sheet", [
    ...exchange(basin, [me, bess, alf],
      [bess, "They’re done. I’ve put your name in them. My master had written ‘whoever’.", { [bess]: "hop" }],
      [alf, "I’ve stitched all the names back on. Your boots can go under number one, where they were always going.", { [alf]: "nod" }],
    ),
    ...exchange(basin, [me, sid, vennKit],
      [sid, "We used to share a blanket at Crown. You had the half with the hole.", { [vennKit]: "off", [sid]: "lean" }],
      [me, "I thought you did.", { [vennKit]: "off", [me]: "startle" }],
      [sid, "It must have been a big hole.", { [vennKit]: "off", [sid]: "nod" }],
      [vennKit, "This shirt’s shrunk.", { [vennKit]: "startle" }],
      [sid, "It’s the same shirt.", { [sid]: "nod" }],
    ),
    ...exchange(basin, [me, ash, tam],
      [ash, "The clubs have signed. He can’t win any of it back. It’s only the shield.", { [tam]: "off", [ash]: "nod" }],
      [tam, "He’s stood on the wing. Where he used to put Kit. There’s nobody near him.", { [tam]: "lean" }],
      [ash, "Does it matter? You say, Coach.", { [ash]: "lean" }, undefined, [
        { label: "Put two on him.", reaction: "He’ll be flattered.", tone: "nod" },
        { label: "Leave him. Hold the middle.", reaction: "That’s what I’d do. Poor man.", tone: "nod" },
      ]],
    ),
  ]),
  settle: two => two,
};

export const fullTime = scene("Full time", [
  ...exchange(basin, [me, vennKit, kit],
    [vennKit, "I was free all afternoon. Nobody passed to me.", { [vennKit]: "sink" }],
    [kit, "I know. You get used to it."],
    [vennKit, "Where do you want me, son?", { [vennKit]: "lean" }],
    [kit, "Out on the wing. I’ll tell you when to wave.", { [kit]: "nod" }],
  ),
  ...exchange(basin, [me, ref, ash],
    [ref, "The city shield. It’s the first one. It only says ‘shield’. They charge by the letter.", { [ash]: "off", [ref]: "hop" }],
    [me, "Captain.", { [me]: "nod" }],
    [ash, "You hold that side. I’ve got this one.", { [ash]: "fired" }],
  ),
  ...exchange(basin, [me, sid, ref],
    [sid, "The six of us had a vote. We’d like to go on. We’ve got a new coach, and it’s me.", { [ref]: "off", [sid]: "nod" }],
    [ref, "There’s one place left on next season’s list.", { [ref]: "lean" }],
    [sid, "Is there a bench?", { [sid]: "lean" }],
    [ref, "There’s always a bench.", { [ref]: "nod" }],
  ),
  ...exchange(basin, [me, tallow, alf],
    [tallow, "That’s the last receipt. And this is for Mr Venn. It’s for collecting his own carriage.", { [alf]: "off", [tallow]: "nod" }],
    [me, "What’ll you do on Tuesdays?", { [alf]: "off" }],
    [tallow, "My grandfather’s asked for the day off. I thought I’d take him somewhere.", { [alf]: "off", [tallow]: "lean" }],
    [alf, "I’ve run out of thread. It came out exactly.", { [alf]: "nod" }],
  ),
]);

export const spring = scene("The spring trial", [
  ...exchange(trial, [me, ida, alf],
    [ida, "It’s a plain lemon cake. I’ve brought the icing separately.", { [alf]: "off", [ida]: "nod" }],
    [alf, "There are forty-one of them. Nobody’s asked about soup.", { [alf]: "startle" }],
  ),
  ...exchange(trial, [me, minn, alf],
    [minn, "That parcel’s come back. Still tied up. ‘For the attention of the coach.’", { [alf]: "off", [minn]: "lean" }],
    [me, "That’s Venn.", { [alf]: "off" }],
    [minn, "That’s you.", { [alf]: "off", [minn]: "nod" }],
  ),
  ...exchange(trial, [me, ash, tam],
    [ash, "There’s a kid sat on your bench.", { [tam]: "off", [ash]: "lean" }],
    [me, "Then I’ll go and sit on it too.", { [tam]: "off", [me]: "nod" }],
    [ash, "Tam. Catch. You start the clock.", { [ash]: "nod" }],
    [tam, "Everybody up! And you two on the bench.", { [tam]: "hop" }],
  ),
]);
