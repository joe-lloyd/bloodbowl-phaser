import { vi } from "vitest";

export interface CloudWrite {
  snapshot: unknown;
  resume: unknown;
}

export const cloud: { writes: CloudWrite[] } = { writes: [] };

export function stubFirebaseEnv(): void {
  vi.stubEnv("VITE_FIREBASE_API_KEY", "test-api-key");
  vi.stubEnv("VITE_FIREBASE_AUTH_DOMAIN", "test.example.com");
  vi.stubEnv("VITE_FIREBASE_PROJECT_ID", "test-project");
  vi.stubEnv("VITE_FIREBASE_APP_ID", "1:1:web:1");
}

export function recordingFirestore(writes: CloudWrite[]) {
  return {
    doc: (_db: unknown, _path: string, id: string) => id,
    serverTimestamp: () => "server-time",
    runTransaction: (
      _db: unknown,
      work: (transaction: {
        get: (ref: string) => Promise<{ data: () => object }>;
        update: (ref: string, data: CloudWrite) => void;
      }) => Promise<void>
    ) =>
      work({
        get: () => Promise.resolve({ data: () => ({}) }),
        update: (_ref, data) => {
          writes.push(data);
        },
      }),
  };
}
