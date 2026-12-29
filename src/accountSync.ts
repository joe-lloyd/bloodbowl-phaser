const sync: { started: Promise<void> | null } = { started: null };

async function askToUpload(count: number): Promise<boolean> {
  const { ask } = await import("./ui/components/menu/ask");
  const teams = count === 1 ? "1 team" : `${String(count)} teams`;
  return ask({
    title: "Upload your teams?",
    body: `This device has ${teams} that your account does not.`,
    yes: "Upload",
    no: "Keep them here",
  });
}

export function accountSync(): Promise<void> {
  sync.started ??= import("./firebase/connectAccount").then(({ connectAccount }) => {
    connectAccount(askToUpload);
  });
  return sync.started;
}
