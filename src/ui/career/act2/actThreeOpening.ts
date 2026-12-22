import type { ActTwo } from "../../../boundary/careerActTwo";
import { exchange, me, type Scene } from "../story";
import type { Choice } from "./choices";
import { alf, hester, portraits, ref, turvey, venn } from "./portraits";

const basin = 2;
const { ash } = portraits;

function scene(title: string, words: Scene["words"]): Scene {
  return { title, words, task: "", answers: [] };
}

export const firstHome = scene("The queue", exchange(basin, [me, turvey, alf],
  [alf, "There’s a queue. We’ve never had a queue. I’ve had to find a rope.", { [turvey]: "off", [alf]: "startle" }],
  [me, "Who for?", { [turvey]: "off" }],
  [alf, "Us. The clerk says win promotion and it’s the First Division, here, on this grass.", { [turvey]: "off", [alf]: "nod" }],
  [turvey, "It’s one stair. Theirs come down it as well. It was built for barges.", { [turvey]: "sink" }],
  [me, "Do barges meet halfway?", { [me]: "lean" }],
  [turvey, "Not twice.", { [turvey]: "nod" }],
));

export const crush = scene("Halfway down", [
  ...exchange(basin, [me, ash],
    [ash, "Ours were going down for the second half. Theirs were coming up for pies. Nobody could turn round.", { [ash]: "quiet" }],
    [me, "I saw you go over the rail."],
    [ash, "There was a boy. He’d dropped his crutch. I only went to give it back.", { [ash]: "quiet" }],
    [ash, "An Orc had him up on his shoulders. One of the Riveters’ lot, come to watch. He didn’t leave a name.", { [ash]: "nod" }],
  ),
  ...exchange(basin, [venn, ref, me],
    [ref, "I’ve an order from the grounds committee. I have to read it standing up.", { [venn]: "off", [ref]: "sink" }],
    [ref, "‘Any club going up must have a separate way in for visitors.’ The Basin has one stair.", { [venn]: "off" }],
    [me, "That’s fair. After today, that’s fair.", { [venn]: "off", [me]: "sink" }],
    [ref, "There’s a second page. ‘Both ways in must have been there last Monday.’ Until you pass, the other club hosts, picks the pitch and keeps the gate.", { [venn]: "off", [ref]: "sink" }],
    [me, "Who’s in the chair?", { [venn]: "off", [me]: "lean" }],
    [venn, "I’ve had it raised.", { [venn]: "nod" }],
    [venn, "The Lamplighters have a front door and a tradesman’s entrance. I thought everybody did.", { [venn]: "lean" }],
  ),
]);

export const inspector: Choice = {
  ask: () => scene("The inspector", exchange(basin, [hester, turvey, me],
    [hester, "Hester Inch. Grounds inspector. I’ve failed these steps twice.", { [turvey]: "off", [hester]: "nod" }],
    [me, "Nobody told us.", { [turvey]: "off", [me]: "startle" }],
    [turvey, "There may have been a letter.", { [turvey]: "sink" }],
    [hester, "There were two. Take an end each. This is a stretcher, and I’m on it.", { [hester]: "lean" }],
    [me, "It won’t turn."],
    [hester, "No. I died at the second landing. I don’t mind whose rule it is, Coach. I want a way out while the crowd’s coming in. Where do your people start?", { [hester]: "lean" }, undefined, [
      { label: "On the old towpath.", reaction: "Good. That’s the way in and the way out. I’ll walk it with you.", tone: "nod" },
      { label: "On the stand.", reaction: "Then they’ll be dry while they wait for the stretcher. I’ll be back about the path.", tone: "lean" },
    ]],
  )),
  settle: (two: ActTwo, pick) => pick === 0
    ? { ...two, flags: { ...two.flags, crew: "towpath" }, ground: { towpath: 1 } }
    : { ...two, flags: { ...two.flags, crew: "stand" }, ground: { towpath: 0, roof: "begun" } },
};
