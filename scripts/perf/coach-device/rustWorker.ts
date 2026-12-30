import { loadRustModule, readRivalChoice } from "../../../src/boundary/rustHost";
import type { RustTiming } from "./protocol";

interface Board {
  text: string;
  seed: number;
  teamId: string;
}

async function timeBoard({ text, seed, teamId }: Board): Promise<RustTiming> {
  const { Rival } = await loadRustModule();
  function choose(level: "hard" | "standard") {
    const rival = Rival.resume(text, level, seed);
    try {
      const start = performance.now();
      const answer = rival.choose();
      const sample = { answer, ms: performance.now() - start };
      if (!sample.answer || readRivalChoice(sample.answer).teamId !== teamId)
        throw new Error(`Rust ${level} did not choose for ${teamId}`);
      return sample.ms;
    } finally {
      rival.free();
    }
  }
  return { hardMs: choose("hard"), standardMs: choose("standard") };
}

addEventListener("message", ({ data }: MessageEvent<Board>) => {
  void timeBoard(data).then(
    (timing) => { postMessage(timing); },
    (error: unknown) => { postMessage(String(error)); }
  );
});
