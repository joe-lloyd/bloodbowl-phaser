import { venueArtPath } from "../../../game/presentation/matchStyle";
import { type Venue } from "../../../game/variants/pitchLayouts";

export function VenueArt({ venue, first = false }: { venue: Venue; first?: boolean }) {
  return (
    <img
      className="mn-venue"
      src={`${venueArtPath(venue)}/card.webp`}
      alt=""
      loading={first ? "eager" : "lazy"}
      fetchPriority={first ? "high" : "auto"}
      decoding="async"
    />
  );
}
