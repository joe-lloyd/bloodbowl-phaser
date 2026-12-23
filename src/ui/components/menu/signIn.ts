import { createContext, useContext } from "react";
import { type AuthUser } from "../../../firebase/session";
import { useAuth } from "../../hooks/useAuth";

export class SignInCancelled extends Error {}

export const SignInContext = createContext<() => Promise<AuthUser>>(() =>
  Promise.reject(new SignInCancelled())
);

export function useSignIn(): () => Promise<AuthUser> {
  return useContext(SignInContext);
}

export function useSignedInThen(): (run: () => void) => Promise<void> {
  const { user } = useAuth();
  const signIn = useSignIn();
  return async (run) => {
    if (!user) {
      try {
        await signIn();
      } catch {
        return;
      }
    }
    run();
  };
}
