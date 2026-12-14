import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { tabFromHash, tabHash } from "../../hooks/useHashTab";
import { EDITOR_TABS } from "./editorTabIds";

export function useRosterStep(teamId: string | undefined) {
  const { pathname, search, hash } = useLocation();
  const navigate = useNavigate();
  const [chosen, setChosen] = useState(true);
  const editing = teamId !== undefined || tabFromHash(hash, EDITOR_TABS) !== undefined;
  return {
    picking: !chosen || !editing,
    setChosen,
    choose: () => {
      setChosen(true);
      void navigate({ pathname, search, hash: tabHash("Hire") });
    },
  };
}
