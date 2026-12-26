import { useLayoutEffect, useRef, useState } from "react";
import { type To, useLocation, useNavigate } from "react-router-dom";
import { tabFromHash, tabHash } from "../../hooks/useHashTab";
import { EDITOR_SECTIONS } from "./editorSections";
import { pickerSpot, scrollMenuToTop } from "./pickerSpot";

export function useRosterStep(teamId: string | undefined) {
  const { pathname, search, hash } = useLocation();
  const navigate = useNavigate();
  const [chosen, setChosen] = useState(true);
  const editing = teamId !== undefined || tabFromHash(hash, EDITOR_SECTIONS) !== undefined;
  const picking = !chosen || !editing;
  const spot = teamId === undefined && !picking ? pickerSpot() : null;
  const wasPicking = useRef(picking);
  useLayoutEffect(() => {
    if (wasPicking.current && !picking) scrollMenuToTop();
    wasPicking.current = picking;
  }, [picking]);
  return {
    picking,
    setChosen,
    choose: () => {
      setChosen(true);
      void navigate({ pathname, search, hash: tabHash("Hire") });
    },
    leave: (to: To, label: string): { to: To; label: string } =>
      spot
        ? { to: { pathname, search, hash: spot.hash }, label: "Back to rosters" }
        : { to, label },
  };
}
