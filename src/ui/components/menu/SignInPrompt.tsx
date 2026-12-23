import { Link } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import { HudButton, hudButtonClass } from "../componentWarehouse/HudKit";
import { useSignIn } from "./signIn";
import { EmptyLibrary } from "./TeamCard";

const PROMPTS = {
  friends: { title: "Find coaches", description: "Sign in to add friends and invite them to a match." },
  match: { title: "Join a match", description: "Sign in to play online." },
  coach: { title: "Play online", description: "Sign in to add friends or join a match." },
};

export function SignInPrompt({ purpose }: { purpose: keyof typeof PROMPTS }) {
  const { onlineAvailable } = useAuth();
  const signIn = useSignIn();
  const { title, description } = PROMPTS[purpose];
  return (
    <EmptyLibrary title={purpose === "coach" && !onlineAvailable ? "Coach" : title}
      description={onlineAvailable ? description : "Online play is off in this build."}>
      {onlineAvailable && (
        <HudButton variant="primary" onClick={() => void signIn().catch(() => undefined)}>
          Sign in
        </HudButton>
      )}
      <Link to="/" className={hudButtonClass()}>
        {purpose === "friends" ? "Back to play" : "Local play"}
      </Link>
    </EmptyLibrary>
  );
}
