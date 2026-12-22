import { useSearchParams } from "react-router-dom";
import { isAdminUser } from "../../../firebase/admin";
import { useAuth } from "../../hooks/useAuth";

export function useActFiveGate() {
  const [params] = useSearchParams();
  const { user } = useAuth();
  return params.get("act5") === "1" || isAdminUser(user);
}
