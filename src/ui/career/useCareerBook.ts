import { useCallback, useEffect, useState } from "react";
import type { Career } from "../../boundary/career";
import {
  openBook, recent, snapshot, cacheSaves, removeSave, removed, reconcileAccount,
  type CareerBook, type CareerSave,
} from "../../boundary/careerBook";
import { fetchCareers, uploadCareer } from "../../firebase/careerSaves";

function visibleHistory(uid: string | null, entries: CareerSave[]) {
  return recent(entries.filter(s => !removed(uid, s.id)));
}

function refreshBook(uid: string | null, book: CareerBook, disk: CareerBook) {
  const local = book.pending.filter(s => "deleted" in s || !removed(uid, s.id));
  const ids = new Set(local.map(s => s.id));
  const pending = [...local, ...disk.pending.filter(s => !ids.has(s.id))];
  return { ...book, pending, history: visibleHistory(uid, [...book.history, ...disk.history]) };
}

function acknowledged(book: CareerBook, id: string) {
  return { ...book, pending: book.pending.filter(slot => slot.id !== id) };
}

function useUploads(uid: string | null, update: (change: (b: CareerBook) => CareerBook) => void, pending: CareerBook["pending"]) {
  const first = pending[0];
  const [failed, setFailed] = useState(false);
  const [retry, refresh] = useState(0);
  const retryUpload = useCallback(() => { refresh(n => n + 1); }, []);
  useEffect(() => {
    addEventListener("online", retryUpload);
    return () => { removeEventListener("online", retryUpload); };
  }, [retryUpload]);
  useEffect(() => {
    if (!uid || !first) return;
    let live = true;
    void uploadCareer(uid, first).then(() => {
      if (!live) return;
      setFailed(false);
      if ("deleted" in first) removeSave(uid, first.id, true);
      else cacheSaves(uid, [first], "confirmed");
      update(b => acknowledged(b, first.id));
    }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [uid, first, update, retry]);
  return { failed, retryUpload };
}

export function useCareerBook(uid: string | null) {
  const [book, update] = useState(() => openBook(uid));
  const [localError, warn] = useState(false);
  const [status, setStatus] = useState(uid ? "Checking account…" : "On this device");
  const [request, refresh] = useState(0);
  const { failed, retryUpload } = useUploads(uid, update, book.pending);
  useEffect(() => {
    if (!uid) return;
    let live = true;

    const before = openBook(uid);
    void fetchCareers(uid).then(entries => {
      if (!live) return;
      if (!reconcileAccount(uid, before, entries)) warn(true);
      update(b => ({ ...b, history: visibleHistory(uid, [...b.history, ...entries]) }));
      setStatus("Account saves");
    }).catch(() => { if (live) setStatus("Account unavailable · showing device copies"); });
    return () => { live = false; };
  }, [uid, request]);
  const save = useCallback((run: Career, title = "") => {
    const slot = snapshot(run, title);
    warn(!cacheSaves(uid, [slot], "local"));
    update(b => ({
      active: run, history: recent([slot, ...b.history]),
      pending: uid ? [...b.pending, slot] : [],
    }));
  }, [uid]);
  const remove = (id: string) => {
    if (!removeSave(uid, id)) {
      warn(true);
      return;
    }
    const disk = openBook(uid);
    update(b => refreshBook(uid, b, disk));
  };
  const sync = () => {
    const disk = openBook(uid);
    update(b => refreshBook(uid, b, disk));
    if (!uid) return;
    setStatus("Checking account…");
    if (failed) retryUpload();
    refresh(n => n + 1);
  };
  const upload = failed ? "Sync failed" : "Waiting to sync";
  return { book, save, remove, sync, localError, status: book.pending.length > 0 ? upload : status };
}
