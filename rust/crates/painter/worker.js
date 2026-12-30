import start, { serve } from "./painter.js";

try {
  await start();
  serve();
} catch {
  self.postMessage(false);
}
