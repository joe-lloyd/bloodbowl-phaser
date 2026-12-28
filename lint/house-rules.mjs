import { layers } from "./layers.mjs";

const ALLOWED_TOOL_COMMENT = /^(\s*@ts-expect-error\s+\S|\s*prettier-ignore|\s*[cv]8 ignore|\s*istanbul ignore|\/\s*<reference\s)/;
const PROOF_CONTRACT = /^@ (verify|requires|ensures|invariant|decreases|pure|ghost|assert)\b/;
const PROOF_SHORTCUT = /^@ (assume|havoc|autohavoc|extern|impure|skip|type|declare-type)\b/;
const DIRECTIVE = /^\s*(eslint|oxlint)-(?<kind>disable-next-line|disable-line|disable|enable)(?<rest>[\s\S]*)$/;

const LOCKED_RULES = new Set([
  "max-lines",
  "max-lines-per-function",
  "complexity",
  "max-depth",
  "max-nested-callbacks",
  "max-params",
  "max-statements",
  "no-nested-ternary",
  "ban-ts-comment",
  "consistent-type-assertions",
  "no-explicit-any",
  "no-non-null-assertion",
  "no-restricted-imports",
  "no-restricted-globals",
  "no-restricted-properties",
  "forbid-elements",
  "no-comments",
  "no-identical-functions",
  "no-duplicated-branches",
  "no-duplicate-string",
  "no-internal-mocks",
  "no-restricted-matchers",
  "no-restricted-vi-methods",
  "prefer-called-with",
  "no-conditional-in-test",
  "max-nested-describe",
  "no-wait-for-timeout",
  "no-networkidle",
  "no-force-option",
  "no-skipped-test",
  "prefer-web-first-assertions",
  "layers",
]);

function splitDirective(rest) {
  const separator = rest.indexOf("--");
  if (separator === -1) return { rules: rest, reason: "" };
  return { rules: rest.slice(0, separator), reason: rest.slice(separator + 2).trim() };
}

function lockedRuleIn(rules) {
  const names = rules.split(/[\s,]+/).filter(Boolean);
  if (names.length === 0) return "every rule";
  return names.find((name) => LOCKED_RULES.has(name.split("/").at(-1)));
}

function problemWith(comment) {
  if (comment.type === "Shebang" || ALLOWED_TOOL_COMMENT.test(comment.value)) return undefined;
  if (comment.type === "Line" && PROOF_CONTRACT.test(comment.value)) return undefined;
  if (PROOF_SHORTCUT.test(comment.value)) return { messageId: "unproven" };
  const directive = DIRECTIVE.exec(comment.value);
  if (!directive?.groups) return { messageId: "comment" };
  if (directive.groups.kind !== "disable-next-line") return { messageId: "scope" };
  const { rules, reason } = splitDirective(directive.groups.rest);
  if (reason === "") return { messageId: "reason" };
  const locked = lockedRuleIn(rules);
  return locked === undefined ? undefined : { messageId: "locked", data: { rule: locked } };
}

const noComments = {
  meta: {
    type: "suggestion",
    schema: [],
    messages: {
      comment: "Delete this comment. Rename or extract until the code says it. Only tool directives with a reason are allowed.",
      unproven: "This line tells the prover to trust instead of check. Prove it, or move the code out of the proven function.",
      scope: "Disable one rule on the next line only, with eslint-disable-next-line or oxlint-disable-next-line.",
      reason: "Give the directive a reason after ` -- `.",
      locked: "{{rule}} has no escape hatch. Change the code instead.",
    },
  },
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          const problem = problemWith(comment);
          if (problem) context.report({ loc: comment.loc, ...problem });
        }
      },
    };
  },
};

function writesBalls(target) {
  for (let node = target; node?.type === "MemberExpression"; node = node.object) {
    if (!node.computed && node.property.name === "balls") return true;
  }
  return false;
}

const noBallWrites = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      write: "Move a ball with placeBall from src/game/rules/balls.ts. It is the only write path.",
    },
  },
  create(context) {
    const check = (target) => {
      if (writesBalls(target)) context.report({ node: target, messageId: "write" });
    };
    return {
      AssignmentExpression(node) {
        check(node.left);
      },
      UpdateExpression(node) {
        check(node.argument);
      },
      UnaryExpression(node) {
        if (node.operator === "delete") check(node.argument);
      },
    };
  },
};

const MOCK_METHODS = new Set(["mock", "doMock", "importMock"]);
const OWN_MODULE = /^(\.{1,2}\/|\/|@\/|~\/|src\/)/;

function mockedPath(node) {
  const { callee } = node;
  if (callee.type !== "MemberExpression" || callee.object.type !== "Identifier") return undefined;
  if (!["vi", "jest"].includes(callee.object.name) || !MOCK_METHODS.has(callee.property.name)) return undefined;
  const [target] = node.arguments;
  const literal = target?.type === "ImportExpression" ? target.source : target;
  return literal?.type === "Literal" && typeof literal.value === "string" ? literal.value : undefined;
}

const noInternalMocks = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      internal:
        "Do not mock your own module {{path}}. Run the real code, and fake only the network edge, the clock or a third-party package.",
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        const path = mockedPath(node);
        if (path !== undefined && OWN_MODULE.test(path)) context.report({ node, messageId: "internal", data: { path } });
      },
    };
  },
};

export default {
  meta: { name: "house" },
  rules: { "no-comments": noComments, "no-ball-writes": noBallWrites, "no-internal-mocks": noInternalMocks, layers },
};
