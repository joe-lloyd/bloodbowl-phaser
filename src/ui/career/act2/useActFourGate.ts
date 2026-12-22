import { useSearchParams } from "react-router-dom";
import { isAdminUser } from "../../../firebase/admin";
import { useAuth } from "../../hooks/useAuth";

export function useActFourGate() {
  const [params] = useSearchParams();
  const { user } = useAuth();
  return params.get("act4") === "1" || isAdminUser(user);
}
