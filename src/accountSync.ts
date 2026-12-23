const sync: { started: Promise<void> | null } = { started: null };

export function accountSync(): Promise<void> {
  sync.started ??= import("./firebase/connectAccount").then(({ connectAccount }) => {
    connectAccount();
  });
  return sync.started;
}
