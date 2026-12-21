import { useSearchParams } from "react-router-dom";
import { isAdminUser } from "../../../firebase/admin";
import { useAuth } from "../../hooks/useAuth";

export function useActTwoGate() {
  const [params] = useSearchParams();
  const { user } = useAuth();
  return params.get("act2") === "1" || isAdminUser(user);
}
