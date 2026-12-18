import { useCallback, useEffect, useSyncExternalStore } from "react";
import { getCurrentUser } from "../../firebase/auth";

type Account = () => string | null;

export interface Kept<Value> {
  readonly value: Value | undefined;
  readonly failure: { readonly reason: unknown } | null;
}

const NOTHING_KEPT: Kept<never> = { value: undefined, failure: null };

const signedInUid: Account = () => getCurrentUser()?.uid ?? null;

class AccountScoped<Key, Entry> {
  protected readonly entries = new Map<Key, Entry>();
  protected stamp = 0;
  private owner: string | null | undefined = undefined;
  private readonly account: Account;

  constructor(account: Account) {
    this.account = account;
  }

  protected sync(): void {
    const now = this.account();
    if (now === this.owner) return;
    this.owner = now;
    this.drop();
  }

  protected drop(): void {
    this.entries.clear();
    this.stamp++;
  }
}

export class KeptSnapshots<Key, Value> extends AccountScoped<Key, Value> {
  constructor(account: Account = signedInUid) {
    super(account);
  }

  read(key: Key): Value | undefined {
    this.sync();
    return this.entries.get(key);
  }

  keep(key: Key, value: Value): void {
    this.sync();
    this.entries.set(key, value);
  }
}

export class KeptLoads<Key, Value> extends AccountScoped<Key, Kept<Value>> {
  private readonly load: (key: Key) => Promise<Value>;
  private readonly running = new Map<Key, symbol>();
  private readonly watchers = new Map<Key, Set<() => void>>();

  constructor(load: (key: Key) => Promise<Value>, account: Account = signedInUid) {
    super(account);
    this.load = load;
  }

  read(key: Key): Kept<Value> {
    this.sync();
    return this.entries.get(key) ?? NOTHING_KEPT;
  }

  watch(key: Key, onChange: () => void): () => void {
    const watchers = this.watchers.get(key) ?? new Set<() => void>();
    watchers.add(onChange);
    this.watchers.set(key, watchers);
    return () => {
      watchers.delete(onChange);
      if (watchers.size === 0 && this.watchers.get(key) === watchers) this.watchers.delete(key);
    };
  }

  refresh(key: Key): void {
    const { value, failure } = this.read(key);
    if (this.running.has(key)) return;
    if (failure) this.write(key, { value, failure: null });
    const run = Symbol("refresh");
    const stamp = this.stamp;
    this.running.set(key, run);
    const settle = (kept: Kept<Value>) => {
      if (this.running.get(key) === run) this.running.delete(key);
      this.sync();
      if (stamp === this.stamp) this.write(key, kept);
    };
    void Promise.resolve()
      .then(() => this.load(key))
      .then(
        (loaded) => {
          settle({ value: loaded, failure: null });
        },
        (reason: unknown) => {
          settle({ value: this.read(key).value, failure: { reason } });
        }
      );
  }

  change(key: Key, change: (value: Value) => Value): void {
    const { value } = this.read(key);
    if (value === undefined) return;
    this.stamp++;
    this.write(key, { value: change(value), failure: null });
  }

  protected override drop(): void {
    super.drop();
    this.running.clear();
  }

  private write(key: Key, kept: Kept<Value>): void {
    this.entries.set(key, kept);
    const watchers = this.watchers.get(key) ?? [];
    for (const onChange of watchers) onChange();
  }
}

export function useKeptLoad<Key, Value>(store: KeptLoads<Key, Value>, key: Key): Kept<Value> {
  const watch = useCallback(
    (onChange: () => void) => store.watch(key, onChange),
    [store, key]
  );
  const kept = useSyncExternalStore(watch, () => store.read(key));
  useEffect(() => {
    store.refresh(key);
  }, [store, key]);
  return kept;
}
