import { exchange, me, type Scene } from "../story";
import { alf, dot, ida, mercy, moss, portraits, ref, tallow, turvey, venn } from "./portraits";

const [penny, basin, pitch] = [1, 2, 3];
const { ash } = portraits;

function scene(title: string, words: Scene["words"]): Scene {
  return { title, words, task: "", answers: [] };
}

export const spareKey = scene("The spare key", [
  ...exchange(basin, [me, turvey, ash],
    [ash, "There’s a wardrobe on the halfway line.", { [turvey]: "off", [ash]: "quiet" }],
    [me, "Whose wardrobe?", { [turvey]: "off", [me]: "startle" }],
    [turvey, "It’s storage. He’s booked it for every Sunday till spring. Tables, mostly. There’s a harp.", { [turvey]: "sink" }],
    [me, "We’ve got a home game on Sunday."],
    [turvey, "He’s got a key, so he’s allowed. I looked it up. I wish I hadn’t.", { [turvey]: "sink" }],
  ),
  ...exchange(pitch, [venn, ref, me],
    [venn, "One roof. One turnstile. Every home game in the First Division, here at Crown. It’s in the terms.", { [ref]: "off", [venn]: "nod" }],
    [me, "We’ve got a ground.", { [ref]: "off" }],
    [venn, "You’ve got a lovely ground. It’s full of tables.", { [ref]: "off", [venn]: "lean" }],
    [ref, "There’s a charge for the storage. The clubs pay it. On their own pitches. I’m only reading it.", { [ref]: "sink" }],
  ),
  ...exchange(pitch, [me, moss, ash],
    [moss, "Moss Pike. Kiln Men. We’re champions. It’s us on Sunday.", { [ash]: "off", [moss]: "nod" }],
    [moss, "You’ve got my brother living under your stand.", { [ash]: "off", [moss]: "lean" }],
    [me, "Turvey’s got a sister?", { [ash]: "off", [me]: "startle" }],
    [moss, "He drained my swimming bath. I was in it.", { [ash]: "off", [moss]: "nod" }],
    [ash, "Is she always like that?", { [moss]: "off", [ash]: "lean" }],
    [me, "She only wants it settled. One side at a time.", { [moss]: "off" }],
  ),
]);

export const otherSide = scene("The other side of the book", [
  ...exchange(pitch, [me, alf, ash],
    [alf, "One man came. He’d brought a bell.", { [ash]: "off", [alf]: "sink" }],
    [me, "Where’s everybody else?", { [ash]: "off" }],
    [ash, "The Basin. It says the Basin on the ticket, so that’s where Dot took them. They’ve been watching the tables.", { [ash]: "nod" }],
  ),
  ...exchange(penny, [me, tallow, ida],
    [tallow, "I’ve turned your book round. It reads better from this side.", { [ida]: "off", [tallow]: "nod" }],
    [me, "Where’s the gate money?", { [ida]: "off", [me]: "lean" }],
    [tallow, "Gone to the laundry. Every crown, every week, till Mr Venn’s loan is paid. The prize money’s in another tin. I did look.", { [ida]: "off", [tallow]: "sink" }],
    [ida, "And the fee for turning up? The league owes every club that.", { [ida]: "lean" }],
    [tallow, "He spent it on the deposit.", { [tallow]: "nod" }],
  ),
  ...exchange(penny, [me, mercy, tallow],
    [mercy, "Mercy Scrip. I own the laundry. Mr Venn bought a league with my money, so I’m here about my money.", { [tallow]: "off", [mercy]: "nod" }],
    [me, "He owes us our wages.", { [tallow]: "off" }],
    [mercy, "Then your players will be short on Friday. I’ve wringers that want turning, and I pay on the night.", { [tallow]: "off", [mercy]: "lean" }],
    [me, "When does the shift finish?", { [tallow]: "off" }],
    [mercy, "Ten minutes after kick-off.", { [tallow]: "off", [mercy]: "nod" }],
    [tallow, "She’s very fair. My grandfather still does her Tuesdays. We buried him in March.", { [mercy]: "off", [tallow]: "lean" }],
  ),
  ...exchange(penny, [me, dot, ash],
    [ash, "I’ve taken the dawn round. Clean sheets, all the way up the hill. I’ll be done by kick-off.", { [dot]: "off", [ash]: "nod" }],
    [me, "When will you sleep?", { [dot]: "off", [me]: "startle" }],
    [ash, "Mondays.", { [dot]: "off", [ash]: "hop" }],
    [dot, "I’ll keep selling them for the Basin. If it’s at Crown, love, that’s him that’s lost.", { [dot]: "lean" }],
  ),
]);
