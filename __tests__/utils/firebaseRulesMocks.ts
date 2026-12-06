import type * as AuthSdk from "firebase/auth";
import type * as FirestoreSdk from "firebase/firestore";
import { appFirestore, watchSignedIn } from "../rules/edge";

export async function firestoreMock(importOriginal: <T>() => Promise<T>) {
  const real = await importOriginal<typeof FirestoreSdk>();
  return { ...real, getFirestore: appFirestore(real.getFirestore) };
}

export async function authMock(importOriginal: <T>() => Promise<T>) {
  const real = await importOriginal<typeof AuthSdk>();
  return { ...real, onAuthStateChanged: watchSignedIn };
}
