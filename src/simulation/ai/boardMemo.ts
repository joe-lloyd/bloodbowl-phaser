const serials = new WeakMap<object, number>();
const counter = { next: 0 };

export function serialOf(value: object): number {
  let serial = serials.get(value);
  if (serial === undefined) {
    serial = counter.next;
    counter.next += 1;
    serials.set(value, serial);
  }
  return serial;
}

type Memo<V> = (owner: object, key: string, make: () => V) => V;

export function memoOn<V>(): Memo<V> {
  const cache = new WeakMap<object, Map<string, V>>();
  return (owner, key, make) => {
    let entries = cache.get(owner);
    if (!entries) cache.set(owner, (entries = new Map<string, V>()));
    let value = entries.get(key);
    if (value === undefined) entries.set(key, (value = make()));
    return value;
  };
}

export function recentOn<V>(limit: number): Memo<V> {
  const cache = new WeakMap<object, Map<string, V>>();
  return (owner, key, make) => {
    let entries = cache.get(owner);
    if (!entries) cache.set(owner, (entries = new Map<string, V>()));
    let value = entries.get(key);
    if (value !== undefined) return value;
    entries.set(key, (value = make()));
    if (entries.size > limit) {
      const [oldest] = entries.keys();
      if (oldest !== undefined) entries.delete(oldest);
    }
    return value;
  };
}
