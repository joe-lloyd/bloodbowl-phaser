import { readFileSync } from "node:fs";
import { deleteApp, type FirebaseApp, initializeApp } from "firebase/app";
import {
  connectFirestoreEmulator,
  type Firestore,
  getFirestore,
  terminate,
} from "firebase/firestore";
import { fixtureValue } from "../../src/testing/fixtureValue";
import {
  firestoreEmulatorHost,
  uploadFirestoreRules,
} from "../../src/boundary/testEnvironment";
import { signIn } from "./edge";

const EMULATOR = firestoreEmulatorHost();
const PROJECT = "demo-bloodbowl-rules";
export const ADMIN = "owner";

const apps: FirebaseApp[] = [];
const dbs = new Map<string, Firestore>();

type EmulatorOptions = NonNullable<Parameters<typeof connectFirestoreEmulator>[3]>;

export function connectEmulator(app: FirebaseApp, options: EmulatorOptions): Firestore {
  const db = getFirestore(app);
  const [host, port] = fixtureValue(EMULATOR).split(":", 2);
  connectFirestoreEmulator(db, fixtureValue(host), Number(port), options);
  return db;
}

export function dbFor(uid: string): Firestore {
  const known = dbs.get(uid);
  if (known) return known;
  const app = initializeApp({ projectId: PROJECT }, `social-${uid}`);
  apps.push(app);
  const db = connectEmulator(app, {
    mockUserToken: uid === ADMIN ? ADMIN : { user_id: uid },
  });
  dbs.set(uid, db);
  return db;
}

export function as<T>(uid: string, work: () => Promise<T>): Promise<T> {
  signIn(uid, dbFor(uid));
  return work();
}

export const PERMISSION_DENIED = { code: "permission-denied" };

export async function loadRules(): Promise<void> {
  const response = await uploadFirestoreRules({
    host: fixtureValue(EMULATOR),
    project: PROJECT,
    rules: readFileSync("firestore.rules", "utf8"),
  });
  if (!response.ok) throw new Error(`The emulator refused firestore.rules: ${response.text}`);
}

export async function closeEmulatorApps(): Promise<void> {
  await Promise.all([...dbs.values()].map((element) => terminate(element)));
  await Promise.all(apps.map((app) => deleteApp(app)));
}

export function uniqueUid(name: string): string {
  return `${name}-${crypto.randomUUID().slice(0, 8)}`;
}
