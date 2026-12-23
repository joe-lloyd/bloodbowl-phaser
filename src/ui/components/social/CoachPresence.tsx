import { useCoachPresence } from "../../hooks/useSocial";

export default function CoachPresence({ uid }: { uid: string }) {
  useCoachPresence(uid);
  return null;
}
