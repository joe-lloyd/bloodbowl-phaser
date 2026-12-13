import { appendFileSync, mkdirSync } from "node:fs";
import path from "node:path";

export type Say = (line: string) => void;

export function botLog(folder: string): Say {
  mkdirSync(folder, { recursive: true });
  const file = path.join(folder, "bot.log");
  return (line) => {
    const stamped = `${new Date().toISOString()} ${line}\n`;
    process.stdout.write(stamped);
    appendFileSync(file, stamped);
  };
}

export function reason(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
