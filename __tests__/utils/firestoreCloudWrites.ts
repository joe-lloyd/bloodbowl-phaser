import { vi } from "vitest";

export const cloud: { writes: unknown[] } = { writes: [] };

export function stubFirebaseEnv(): void {
  vi.stubEnv("VITE_FIREBASE_API_KEY", "test-api-key");
  vi.stubEnv("VITE_FIREBASE_AUTH_DOMAIN", "test.example.com");
  vi.stubEnv("VITE_FIREBASE_PROJECT_ID", "test-project");
  vi.stubEnv("VITE_FIREBASE_APP_ID", "1:1:web:1");
}

export function recordingFirestore(writes: unknown[]) {
  return {
    doc: (_db: unknown, _path: string, id: string) => id,
    serverTimestamp: () => "server-time",
    runTransaction: (
      _db: unknown,
      work: (transaction: {
        get: (ref: string) => Promise<{ data: () => object }>;
        set: (ref: string, data: unknown) => void;
      }) => Promise<void>
    ) =>
      work({
        get: () => Promise.resolve({ data: () => ({}) }),
        set: (_ref, data) => {
          writes.push(data);
        },
      }),
  };
}
