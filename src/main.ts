import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./ui/App";
import { EventBus } from "./services/EventBus";
import { accountSync } from "./accountSync";
import { startPwa } from "./boundary/pwa";

const eventBus = new EventBus();

startPwa();

const reactRoot = document.querySelector("#react-root");
if (reactRoot) {
  const root = createRoot(reactRoot);
  root.render(createElement(App, { eventBus }));
  console.log("⚛️  React UI - Initialized!");
} else {
  console.error("React root element not found!");
}

async function syncAccount(): Promise<void> {
  try {
    await accountSync();
  } catch (error: unknown) {
    console.warn("The account sync did not load", error);
  }
}

void syncAccount();
globalThis.eventBus = eventBus;

console.log("🏈 Blood Bowl Sevens - Ready!");
console.log("📡 EventBus - Ready for communication!");
