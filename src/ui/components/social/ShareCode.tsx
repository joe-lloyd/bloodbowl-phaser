import { useState } from "react";
import { formatFriendCode } from "../../../social/friends";
import { HudButton } from "../componentWarehouse/HudKit";
import "./friends.css";

export function ShareCode({ kind, value }: {
  kind: "friend" | "lobby";
  value: string | undefined;
}) {
  const [status, setStatus] = useState<"idle" | "copied" | "manual">("idle");
  const code = kind === "friend" && value ? formatFriendCode(value) : value;
  const copy = async () => {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setStatus("copied");
    } catch {
      setStatus("manual");
    }
  };
  return (
    <div className="mn-friend-code">
      <span className="hud-label">{kind === "friend" ? "Your code" : "Code"}</span>
      <strong data-testid={`${kind}-code`} data-code={value}>{code ?? "…"}</strong>
      <HudButton disabled={!code} onClick={() => void copy()}>
        {status === "copied" ? "Copied" : "Copy"}
      </HudButton>
      {status === "manual" && <span role="status">Select the code to copy it manually.</span>}
    </div>
  );
}
