import { z } from "zod";

const routerEntry = z.object({ idx: z.number().positive() });

export function backWithinApp(): void {
  if (routerEntry.safeParse(history.state).success) history.back();
}
