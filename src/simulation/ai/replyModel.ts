type Leaf = readonly [number];
type Split = readonly [number, number, number, number];
type TreeNode = Leaf | Split;

export type ReplyModel =
  | {
      kind: "linear";
      bias: number;
      weights: readonly number[];
    }
  | {
      kind: "trees";
      base: number;
      trees: readonly (readonly TreeNode[])[];
    };

function treeValue(nodes: readonly TreeNode[], inputs: readonly number[]): number {
  let node = nodes[0];
  while (node?.length === 4) {
    const [feature, threshold, left, right] = node;
    node = nodes[(inputs[feature] ?? 0) <= threshold ? left : right];
  }
  return node?.[0] ?? 0;
}

export function predictReply(model: ReplyModel, inputs: readonly number[]): number {
  switch (model.kind) {
    case "linear":
      return model.weights.reduce(
        (sum, weight, i) => sum + weight * (inputs[i] ?? 0),
        model.bias
      );
    case "trees":
      return model.trees.reduce(
        (sum, nodes) => sum + treeValue(nodes, inputs),
        model.base
      );
  }
}
