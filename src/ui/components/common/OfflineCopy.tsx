import { askForOfflineCopy, type OfflineArt } from "../../../boundary/offlineArt";
import { missingBytes } from "../../hooks/useOfflineArt";
import { useTeamLibrary } from "../../hooks/useTeamLibrary";
import { HudButton } from "../componentWarehouse/HudKit";

const MEGABYTE = 1_000_000;

export default function OfflineCopy({ art }: { art: OfflineArt }) {
  const [library] = useTeamLibrary();
  const bytes = missingBytes(art, library.map((team) => team.rosterName));
  return (
    <HudButton variant="ghost" onClick={askForOfflineCopy}>
      Save for offline play ({Math.round(bytes / MEGABYTE)} MB)
    </HudButton>
  );
}
