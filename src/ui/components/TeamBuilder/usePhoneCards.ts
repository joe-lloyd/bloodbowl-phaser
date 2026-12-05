import { useMediaQuery } from "../../hooks/useMediaQuery";

const PHONE_CARDS_QUERY = "(max-width: 639px)";

export function usePhoneCards(): boolean {
  return useMediaQuery(PHONE_CARDS_QUERY);
}
