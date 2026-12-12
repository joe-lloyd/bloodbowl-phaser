import { type ReactNode, useId, useState } from "react";
import { HudTabs, hudTabId } from "../componentWarehouse/HudKit";

const tabs = [
  { id: "score", label: "Scorecard" },
  { id: "mvp", label: "MVP" },
  { id: "touchdowns", label: "Awarded touchdowns" },
] as const;

export function MatchAwards({ score, mvp, touchdowns }: {
  score: ReactNode;
  mvp: ReactNode;
  touchdowns: ReactNode;
}) {
  const id = useId();
  const [tab, setTab] = useState<(typeof tabs)[number]["id"]>("mvp");
  return (
    <>
      <HudTabs label="Match awards" idBase={id} tabs={tabs} value={tab} onChange={setTab} />
      <div className="mr-content hud-scroll" key={tab} role="tabpanel"
        id={id + "-panel"} aria-labelledby={hudTabId(id, tab)}>
        {tab === "score" && score}
        {tab === "mvp" && <div className="mr-pair">{mvp}</div>}
        {tab === "touchdowns" && (
          <>
            <p className="mb-4">After a concession, assign one player for each awarded touchdown.</p>
            <div className="mr-pair">{touchdowns}</div>
          </>
        )}
      </div>
    </>
  );
}
