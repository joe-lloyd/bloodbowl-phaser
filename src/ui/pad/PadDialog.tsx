import { type ReactNode, useLayoutEffect, useRef } from "react";

export function PadDialog({ name, testId, className, start, onClose, children }: {
  name: string;
  testId: string;
  className: string;
  start: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const node = dialog.current;
    if (!node) return;
    node.showModal();
    const first = node.querySelector<HTMLElement>(start) ?? node.querySelector("button");
    first?.focus();
    return () => {
      node.close();
    };
  }, [start]);
  return (
    <dialog
      ref={dialog}
      aria-label={name}
      data-testid={testId}
      className={`pad-dialog ${className}`}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <p className="pad-dialog-name">{name}</p>
      {children}
    </dialog>
  );
}
