import { firebaseAppConfig } from "../boundary/firebaseEnvironment";

export function isFirebaseConfigured(): boolean {
  return firebaseAppConfig() !== null;
}
