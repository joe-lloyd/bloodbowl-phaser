import { createRoot } from "react-dom/client";
import { HudButton } from "../componentWarehouse/HudKit";
import { LibraryDialog } from "../menu/LibraryDialog";

export function askToReplace(warning: string): Promise<boolean> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  return new Promise((resolve) => {
    const answer = (replace: boolean) => {
      root.unmount();
      host.remove();
      resolve(replace);
    };
    const keep = () => { answer(false); };
    root.render(
      <LibraryDialog label="Replace the saved match?" onDismiss={keep}>
        <h2>Replace the saved match?</h2>
        <p className="my-3">{warning}</p>
        <div className="mt-5 flex flex-wrap justify-between gap-2">
          <HudButton onClick={keep}>Keep it</HudButton>
          <HudButton variant="primary" onClick={() => { answer(true); }}>
            Replace it
          </HudButton>
        </div>
      </LibraryDialog>
    );
  });
}
