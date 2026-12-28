import { dirname, join, relative, resolve, sep } from "node:path";
import contract from "../architecture.json" with { type: "json" };

const CAPABILITY_GLOBALS = {
  clock: ["Date", "performance", "Temporal"],
  randomness: ["Math.random", "crypto"],
  io: [
    "fetch",
    "XMLHttpRequest",
    "WebSocket",
    "EventSource",
    "localStorage",
    "sessionStorage",
    "indexedDB",
    "caches",
    "document",
    "window",
    "navigator",
    "location",
    "globalThis",
  ],
  env: ["process"],
  logging: ["console"],
  timers: ["setTimeout", "setInterval", "setImmediate", "requestAnimationFrame", "requestIdleCallback", "queueMicrotask"],
};

function contractProblem(name, layer, names) {
  if (!Array.isArray(layer.folders) || !Array.isArray(layer.imports)) return `layer ${name} needs a folders list and an imports list`;
  const unknownLayer = layer.imports.find((other) => !names.includes(other));
  if (unknownLayer !== undefined) return `layer ${name} imports unknown layer ${unknownLayer}`;
  const unknownCapability = (layer.forbid ?? []).find((capability) => !Object.hasOwn(CAPABILITY_GLOBALS, capability));
  if (unknownCapability !== undefined) return `layer ${name} forbids unknown capability ${unknownCapability}`;
  return undefined;
}

function checkedContract(raw) {
  const names = Object.keys(raw.layers);
  for (const [name, layer] of Object.entries(raw.layers)) {
    const problem = contractProblem(name, layer, names);
    if (problem !== undefined) throw new Error(`architecture.json: ${problem}`);
  }
  return raw;
}

const ARCHITECTURE = checkedContract(contract);
const PROJECT_ROOT = dirname(import.meta.dirname);
const SOURCE_ROOT = join(PROJECT_ROOT, ARCHITECTURE.source);
const DEEPEST_FOLDER_FIRST = Object.entries(ARCHITECTURE.layers)
  .flatMap(([name, { folders }]) => folders.map((folder) => ({ folder, name })))
  .sort((left, right) => right.folder.length - left.folder.length);

function layerOf(path) {
  const inside = relative(SOURCE_ROOT, path).split(sep).join("/");
  return DEEPEST_FOLDER_FIRST.find(({ folder }) => inside === folder || inside.startsWith(`${folder}/`))?.name;
}

function importedPath(specifier, file) {
  if (specifier.startsWith(".")) return resolve(dirname(file), specifier);
  if (specifier.startsWith("@/")) return join(SOURCE_ROOT, specifier.slice(2));
  if (specifier.startsWith("/")) return join(PROJECT_ROOT, specifier);
  return undefined;
}

function packageProblem(name, specifier) {
  const allowed = ARCHITECTURE.layers[name].packages;
  const target = specifier.split("/").slice(0, specifier.startsWith("@") ? 2 : 1).join("/");
  if (allowed === undefined || allowed.includes(target)) return undefined;
  return { messageId: "package", data: { layer: name, target } };
}

function importProblem(name, specifier, file) {
  const path = importedPath(specifier, file);
  if (path === undefined) return packageProblem(name, specifier);
  const target = layerOf(path);
  if (target === name || ARCHITECTURE.layers[name].imports.includes(target)) return undefined;
  return { messageId: "layer", data: { layer: name, target: target ?? "a file outside every layer" } };
}

function importVisitors(check) {
  const visit = (node) => {
    if (typeof node.source?.value === "string") check(node.source);
  };
  return {
    ImportDeclaration: visit,
    ExportNamedDeclaration: visit,
    ExportAllDeclaration: visit,
    ImportExpression: visit,
    TSImportType: visit,
  };
}

function memberName(identifier) {
  const { parent } = identifier;
  if (parent?.type !== "MemberExpression" || parent.object !== identifier || parent.computed) return undefined;
  return parent.property.name;
}

function globalReferences(scope, entry) {
  const [name, property] = entry.split(".");
  const declared = scope.set.get(name)?.references ?? [];
  const undeclared = scope.through.filter((reference) => reference.identifier.name === name);
  return [...declared, ...undeclared].filter(
    (reference) => reference.isValueReference && (property === undefined || memberName(reference.identifier) === property),
  );
}

function forbiddenUses(scope, layer) {
  return (ARCHITECTURE.layers[layer].forbid ?? []).flatMap((capability) =>
    CAPABILITY_GLOBALS[capability].flatMap((entry) =>
      globalReferences(scope, entry).map((reference) => ({ node: reference.identifier, data: { layer, entry, capability } })),
    ),
  );
}

export const layers = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      layer: "{{layer}} may not import {{target}}. architecture.json lists the layers each layer may import.",
      package: "{{layer}} may not import {{target}}. architecture.json lists the packages this layer may use.",
      capability: "{{layer}} may not use {{entry}}, because architecture.json forbids {{capability}} there. Take the value as a parameter.",
    },
  },
  create(context) {
    const name = layerOf(context.filename);
    if (name === undefined) return {};
    return {
      ...importVisitors((source) => {
        const problem = importProblem(name, source.value, context.filename);
        if (problem !== undefined) context.report({ node: source, ...problem });
      }),
      Program(node) {
        const uses = forbiddenUses(context.sourceCode.getScope(node), name);
        for (const use of uses) context.report({ ...use, messageId: "capability" });
      },
    };
  },
};
