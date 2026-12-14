import { useLocation, useNavigate } from "react-router-dom";

export const tabHash = (id: string): string =>
  id.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-");

export function tabFromHash<Id extends string>(
  hash: string,
  tabs: readonly Id[]
): Id | undefined {
  const wanted = hash.slice(1).toLowerCase();
  return tabs.find((id) => tabHash(id) === wanted);
}

export function useHashTab<Id extends string>(
  tabs: readonly Id[],
  fallback: Id
): [Id, (id: Id) => void] {
  const { pathname, search, hash } = useLocation();
  const navigate = useNavigate();
  const tab = tabFromHash(hash, tabs) ?? fallback;
  const choose = (id: Id) => {
    if (id !== tab) void navigate({ pathname, search, hash: tabHash(id) });
  };
  return [tab, choose];
}
