import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { HudButton } from "../componentWarehouse/HudKit";
import { LibraryDialog } from "./LibraryDialog";

interface Question {
  title: string;
  body: string;
  yes: string;
  no: string;
}

function openDialog<Answer>(
  dialog: (answer: (value: Answer) => void) => ReactNode
): Promise<Answer> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  return new Promise((resolve) => {
    root.render(
      dialog((value) => {
        root.unmount();
        host.remove();
        resolve(value);
      })
    );
  });
}

export function ask({ title, body, yes, no }: Question): Promise<boolean> {
  return openDialog<boolean>((answer) => (
    <LibraryDialog label={title} onDismiss={() => { answer(false); }}>
      <h2>{title}</h2>
      <p className="my-3">{body}</p>
      <div className="mt-5 flex flex-wrap justify-between gap-2">
        <HudButton onClick={() => { answer(false); }}>{no}</HudButton>
        <HudButton variant="primary" onClick={() => { answer(true); }}>{yes}</HudButton>
      </div>
    </LibraryDialog>
  ));
}

export function refuse(reason = "The rules don’t allow it right now."): void {
  void tell("That can’t be done", reason);
}

export async function tell(title: string, body: string): Promise<void> {
  await openDialog<null>((answer) => (
    <LibraryDialog label={title} onDismiss={() => { answer(null); }}>
      <h2>{title}</h2>
      <p className="my-3">{body}</p>
      <HudButton variant="primary" block onClick={() => { answer(null); }}>OK</HudButton>
    </LibraryDialog>
  ));
}
