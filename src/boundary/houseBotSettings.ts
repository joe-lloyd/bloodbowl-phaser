import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { z } from "zod";

const DEFAULT_HOME = path.join(homedir(), ".bb-house-bot");

const settingsSchema = z.object({
  HOUSE_BOT_HOME: z.string().min(1).default(DEFAULT_HOME),
  HOUSE_BOT_MATCHES: z.coerce.number().int().min(0).default(0),
  HOUSE_BOT_THREADS: z.coerce.number().int().min(1).max(8).default(3),
});

const loginSchema = z.object({
  email: z.email(),
  password: z.string().min(16),
});

export type HouseBotLogin = z.infer<typeof loginSchema>;

export interface HouseBotSettings {
  home: string;
  logs: string;
  matches: number;
  threads: number;
}

export function houseBotSettings(): HouseBotSettings {
  const environment = settingsSchema.parse(process.env);
  return {
    home: environment.HOUSE_BOT_HOME,
    logs: path.join(environment.HOUSE_BOT_HOME, "logs"),
    matches: environment.HOUSE_BOT_MATCHES,
    threads: environment.HOUSE_BOT_THREADS,
  };
}

export function houseBotLogin({ home, email }: { home: string; email: string }): {
  login: HouseBotLogin;
  made: boolean;
} {
  const file = path.join(home, "credentials.json");
  if (existsSync(file)) {
    return { login: loginSchema.parse(JSON.parse(readFileSync(file, "utf8"))), made: false };
  }
  const login = { email, password: randomBytes(24).toString("base64url") };
  mkdirSync(home, { recursive: true });
  writeFileSync(file, JSON.stringify(login), { mode: 0o600 });
  return { login, made: true };
}
