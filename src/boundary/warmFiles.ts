const LANES = 3;

const warmed = new Set<string>();
const queue: string[] = [];
const lanes = { running: 0, stop: new AbortController() };

function savesData(): boolean {
  return "connection" in navigator && typeof navigator.connection === "object" && navigator.connection !== null
    && "saveData" in navigator.connection && navigator.connection.saveData === true;
}

async function runLane(): Promise<void> {
  lanes.running += 1;
  for (let url = queue.shift(); url !== undefined; url = queue.shift()) {
    try {
      const response = await fetch(url, { priority: "low", signal: lanes.stop.signal });
      await response.blob();
    } catch {
      warmed.delete(url);
    }
  }
  lanes.running -= 1;
}

export function warmFiles(urls: readonly string[]): void {
  if (typeof fetch === "undefined" || savesData()) return;
  for (const url of urls) {
    if (warmed.has(url)) continue;
    warmed.add(url);
    queue.push(url);
  }
  while (lanes.running < LANES && queue.length > 0) void runLane();
}

export function stopWarming(): void {
  for (const url of queue.splice(0)) warmed.delete(url);
  lanes.stop.abort();
  lanes.stop = new AbortController();
}
