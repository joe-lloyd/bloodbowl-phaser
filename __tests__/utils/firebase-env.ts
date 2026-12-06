import { afterAll, beforeAll, vi } from "vitest";

export function registerFirebaseEnv(): void {
  beforeAll(() => {
    vi.stubEnv("VITE_FIREBASE_API_KEY", "test-key");
    vi.stubEnv("VITE_FIREBASE_AUTH_DOMAIN", "test.firebaseapp.com");
    vi.stubEnv("VITE_FIREBASE_PROJECT_ID", "test-project");
    vi.stubEnv("VITE_FIREBASE_APP_ID", "1:1:web:1");
  });

  afterAll(() => {
    vi.unstubAllEnvs();
  });
}
