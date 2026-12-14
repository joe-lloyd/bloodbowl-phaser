export interface UploadThrottle<T> {
  push(value: T): void;
  flush(): void;
  cancel(): void;
}

export function uploadThrottle<T>(
  upload: (value: T) => void,
  intervalMs: number
): UploadThrottle<T> {
  let waiting: { value: T } | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let lastSent = -Infinity;

  const send = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    if (!waiting) return;
    const { value } = waiting;
    waiting = null;
    lastSent = Date.now();
    upload(value);
  };

  return {
    push(value) {
      waiting = { value };
      if (timer) return;
      timer = setTimeout(send, Math.max(0, lastSent + intervalMs - Date.now()));
    },
    flush: send,
    cancel() {
      if (timer) clearTimeout(timer);
      timer = null;
      waiting = null;
    },
  };
}
