import { collection, doc, getDocsFromServer, limit, orderBy, query, setDoc } from "firebase/firestore";
import { readSave, type CareerSave } from "../boundary/careerBook";
import { firebaseDocument } from "../boundary/firebaseJson";
import { getDb } from "./config";

function library(uid: string) {
  return collection(getDb(), "users", uid, "saved-matches");
}

export async function fetchCareers(uid: string) {
  const results = await Promise.all(["careerManual", "careerAuto"].map(field =>
    getDocsFromServer(query(library(uid), orderBy(field, "desc"), limit(20)))));
  return results.flatMap(result => result.docs.flatMap(d => readSave(d.data()) ?? []));
}

export function uploadCareer(uid: string, entry: CareerSave) {
  const field = entry.title ? "careerManual" : "careerAuto";
  return setDoc(doc(library(uid), "career-" + entry.id), firebaseDocument({ ...entry, [field]: entry.time }));
}
