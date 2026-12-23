import { useEffect, useState } from "react";

export interface ActiveMatch {
  code: string;
  path: string;
  label: string;
}

async function findActiveMatch(uid: string): Promise<ActiveMatch | null> {
  const { fetchLobby, getActiveMatchCode } = await import("../../../firebase/lobby");
  const code = await getActiveMatchCode(uid);
  if (!code) return null;
  const lobby = await fetchLobby(code);
  if (lobby?.status === "active")
    return { code, path: `/online/play/${code}`, label: "Match" };
  if (lobby?.status === "lobby")
    return { code, path: `/online/lobby/${code}`, label: "Lobby" };
  return null;
}

export function useActiveMatch(
  uid: string | null,
  pathname: string
): ActiveMatch | null {
  const [found, setFound] = useState<{
    uid: string;
    match: ActiveMatch | null;
  } | null>(null);
  useEffect(() => {
    if (!uid) return;
    let cancelled = false;
    findActiveMatch(uid)
      .then((match) => {
        if (!cancelled) setFound({ uid, match });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [uid, pathname]);
  return uid && found?.uid === uid ? found.match : null;
}
