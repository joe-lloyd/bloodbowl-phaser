import { loadRustModule, type RustRival } from "../boundary/rustHost";
import { type RivalReply, type RivalRequest, rivalRequestSchema } from "./rivalMessages";

const desk: { rival: RustRival | null; lane: Promise<void> } = {
  rival: null,
  lane: Promise.resolve(),
};

function reply(message: RivalReply): void {
  postMessage(message);
}

function choose(rival: RustRival, id: number, checksum: string): void {
  if (rival.checksum() !== checksum) {
    reply({ id, lost: true });
    return;
  }
  const choice = rival.choose();
  reply({ id, lost: false, ...(choice !== undefined && { choice }) });
}

async function answer(request: RivalRequest): Promise<void> {
  if (request.kind === "open") {
    const { Rival } = await loadRustModule();
    desk.rival = Rival[request.opening](request.text, request.level, request.seed);
    return;
  }
  const { rival } = desk;
  if (!rival) return;
  switch (request.kind) {
    case "deed":
      rival.follow(request.deed);
      break;
    case "resync":
      rival.resync(request.state);
      break;
    case "accepted":
      rival.takeAccepted();
      break;
    case "choose":
      choose(rival, request.id, request.checksum);
      break;
  }
}

addEventListener("message", ({ data }: MessageEvent) => {
  const request = rivalRequestSchema.parse(data);
  desk.lane = desk.lane
    .then(() => answer(request))
    .catch((error: unknown) => {
      console.error("[Rival]", error);
      if (request.kind === "choose") reply({ id: request.id, lost: true });
    });
});
