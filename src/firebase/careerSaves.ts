import { collection, deleteDoc, doc, getDocsFromServer, limit, orderBy, query, setDoc } from "firebase/firestore";
import { readSave, type SaveChange } from "../boundary/careerBook";
import { encodeCareer } from "../boundary/career";
import { firebaseDocument } from "../boundary/firebaseJson";
import { getDb } from "./config";

function library(uid: string) {
  return collection(getDb(), "users", uid, "saved-matches");
}

export async function fetchCareers(uid: string) {
  const saves = library(uid);
  const manual = query(saves, orderBy("careerManual", "desc"));
  const auto = query(saves, orderBy("careerAuto", "desc"), limit(20));
  const results = await Promise.all([getDocsFromServer(manual), getDocsFromServer(auto)]);
  return results.flatMap(result => result.docs.flatMap(d => readSave(d.data()) ?? []));
}

export function uploadCareer(uid: string, entry: SaveChange) {
  if ("deleted" in entry) return deleteDoc(doc(library(uid), "career-" + entry.id));
  const field = entry.title ? "careerManual" : "careerAuto";
  return setDoc(doc(library(uid), "career-" + entry.id), firebaseDocument({ id: entry.id, title: entry.title, time: entry.time, run: encodeCareer(entry.run), [field]: entry.time }));
}
