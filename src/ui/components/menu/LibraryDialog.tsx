import { type ReactNode, useLayoutEffect, useRef } from "react";
import "./cards.css";

export function LibraryDialog({
  label,
  children,
  onDismiss,
}: {
  label: string;
  children: ReactNode;
  onDismiss: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    node.showModal();
    return () => {
      node.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={label}
      className="mn-library-dialog hud-scroll"
      onCancel={(event) => {
        event.preventDefault();
        onDismiss();
      }}
    >
      {children}
    </dialog>
  );
}
