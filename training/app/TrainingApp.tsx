import { useEffect, useState } from "react";
import { HudTabs } from "../../src/ui/components/componentWarehouse/HudPanel";
import {
  PageHeader,
  PageShell,
} from "../../src/ui/components/componentWarehouse/HudPage";
import { CandidatesScreen } from "./CandidatesScreen";
import { CoverageScreen } from "./CoverageScreen";
import { RunsScreen } from "./RunsScreen";
import { TeamsScreen } from "./TeamsScreen";
import { TrainingScreen } from "./TrainingScreen";
import { WeightsScreen } from "./WeightsScreen";
import { XrayScreen } from "./XrayScreen";
import { ScreenVisit } from "./screenVisit";
import { registerWebMcp } from "./webMcp";

const SCREENS = [
  { id: "weights", label: "Weights", show: WeightsScreen },
  { id: "teams", label: "Teams", show: TeamsScreen },
  { id: "candidates", label: "Candidates", show: CandidatesScreen },
  { id: "runs", label: "Runs", show: RunsScreen },
  { id: "training", label: "Training", show: TrainingScreen },
  { id: "coverage", label: "Coverage", show: CoverageScreen },
  { id: "xray", label: "X-ray", show: XrayScreen },
] as const;

type ScreenId = (typeof SCREENS)[number]["id"];

const screenAt = (hash: string) =>
  SCREENS.find((s) => `#${s.id}` === hash) ?? SCREENS[0];

export function TrainingApp() {
  const [id, setId] = useState<ScreenId>(() => screenAt(location.hash).id);
  const [visits, setVisits] = useState(0);
  useEffect(() => registerWebMcp(), []);
  return (
    <PageShell width="wide">
      <PageHeader
        title="Training ground"
        actions={
          <HudTabs
            label="Screens"
            idBase="screen"
            tabs={SCREENS}
            value={id}
            onChange={(next) => {
              history.replaceState(null, "", `#${next}`);
              setId(next);
              setVisits((n) => n + 1);
            }}
          />
        }
      />
      <div id="screen-panel" role="tabpanel">
        {SCREENS.map(({ id: screen, show: Screen }) => (
          <div key={screen} hidden={screen !== id}>
            <ScreenVisit.Provider value={screen === id ? visits : null}>
              <Screen />
            </ScreenVisit.Provider>
          </div>
        ))}
      </div>
    </PageShell>
  );
}
