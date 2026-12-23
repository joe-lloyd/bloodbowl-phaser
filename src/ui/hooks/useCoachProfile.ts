import { useCallback, useEffect, useState } from "react";
import { type AuthUser } from "../../firebase/session";
import { defaultCoachName } from "../../social/friends";

const loadCoaches = () => import("../../firebase/coaches");

export interface UseCoachProfile {
  coachName: string | null;

  effectiveName: string;
  loading: boolean;
  save: (name: string) => Promise<void>;
}

export function useCoachProfile(user: AuthUser | null): UseCoachProfile {
  const [coachName, setName] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) {
      setName(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void loadCoaches()
      .then(({ getCoachName }) => getCoachName(user.uid))
      .then((name) => {
        if (!cancelled) setName(name);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const save = useCallback(
    async (name: string) => {
      if (!user) return;
      const trimmed = name.trim();
      if (!trimmed) return;
      const { setCoachName } = await loadCoaches();
      await setCoachName(user.uid, trimmed);
      setName(trimmed);
    },
    [user]
  );

  return {
    coachName,
    effectiveName: coachName ?? (user ? defaultCoachName(user.uid) : "Coach"),
    loading,
    save,
  };
}
