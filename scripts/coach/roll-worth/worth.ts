import model from "./trees.json" with { type: "json" };

type Trees = readonly (readonly (readonly number[])[])[];

function leafOf(tree: Trees[number], view: readonly number[]): number {
  let node = tree[0];
  while (node) {
    const [feature = -1, cut = 0, left = 0, worth = 0] = node;
    if (feature === -1) return worth;
    node = tree[(view[feature] ?? 0) > cut ? left + 1 : left];
  }
  return 0;
}

export const worthOf = (view: readonly number[], trees: Trees = model.trees): number =>
  trees.reduce((sum, tree) => sum + leafOf(tree, view), 0);
