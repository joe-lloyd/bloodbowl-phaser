/** Check public documentation without reading ignored reference material. */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { marked } from "marked";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
/** List repository paths without traversing ignored reference folders. */
const gitFiles = (...args) =>
  execFileSync("git", ["ls-files", "-z", ...args], {
    cwd: root,
    encoding: "utf8",
  })
    .split("\0")
    .filter(Boolean);
const tracked = gitFiles("--cached");
const failures = [];
for (const file of tracked) {
  if (
    /^docs\/(pdfs|rulebook)\//i.test(file) ||
    /^docs\/.*\.(pdf|epub|mobi)$/i.test(file)
  ) {
    failures.push(`${file}: private reference material must stay ignored`);
  }
}
const publicFiles = new Set([
  ...tracked,
  ...gitFiles("--others", "--exclude-standard"),
]);
let documents = 0;
for (const file of publicFiles) {
  if (
    !(file.startsWith("docs/") && file.endsWith(".md")) &&
    !/(^|\/)README\.md$/.test(file)
  )
    continue;
  const absolute = path.join(root, file);
  if (!existsSync(absolute)) continue;
  documents++;
  const tokens = marked.lexer(readFileSync(absolute, "utf8"));
  marked.walkTokens(tokens, (token) => {
    if (token.type !== "link" && token.type !== "image") return;
    const href = token.href;
    if (
      /^[a-z][a-z0-9+.-]*:/i.test(href) ||
      href.startsWith("#") ||
      href.startsWith("//")
    )
      return;
    let target;
    try {
      // A filename may contain bare percent signs alongside URL escapes.
      target = decodeURIComponent(
        href.split(/[?#]/)[0].replace(/%(?![0-9a-f]{2})/gi, "%25")
      );
    } catch {
      failures.push(`${file}: invalid URL encoding in link target ${href}`);
      return;
    }
    if (!target) return;
    const resolved = target.startsWith("/")
      ? path.resolve(root, target.slice(1))
      : path.resolve(path.dirname(absolute), target);
    if (!existsSync(resolved))
      failures.push(`${file}: missing link target ${href}`);
  });
}
// Runtime code must not import an ignored reference folder.
for (const file of tracked.filter((entry) =>
  /^src\/.*\.[cm]?[jt]sx?$/.test(entry)
)) {
  const absolute = path.join(root, file);
  if (
    existsSync(absolute) &&
    statSync(absolute).isFile() &&
    /(?:\bfrom\s*|\bimport\s*(?:\(\s*)?)\s*["'][^"']*docs\/(?:pdfs|rulebook)\//.test(
      readFileSync(absolute, "utf8")
    )
  ) {
    failures.push(`${file}: runtime import depends on private references`);
  }
}
/** Rule IDs whose checklist status starts with missing, differs or check. */
function checklistGaps() {
  const gaps = new Set();
  const tokens = marked.lexer(
    readFileSync(path.join(root, "docs/SEVENS_RULES.md"), "utf8")
  );
  for (const table of tokens.filter((token) => token.type === "table")) {
    const columns = table.header.map((cell) => cell.text);
    const id = columns.indexOf("ID");
    const status = columns.indexOf("Status");
    if (id === -1 || status === -1) continue;
    for (const row of table.rows) {
      if (/^(missing|differs|check)\b/i.test(row[status].text))
        gaps.add(row[id].text);
    }
  }
  return gaps;
}

/** Rule IDs that open the bullets of STATUS.md's gap list. */
function statusGaps() {
  const tokens = marked.lexer(
    readFileSync(path.join(root, "docs/STATUS.md"), "utf8")
  );
  const start = tokens.findIndex(
    (token) =>
      token.type === "heading" && token.text === "Rules and progression gaps"
  );
  const end = tokens.findIndex(
    (token, index) => index > start && token.type === "heading"
  );
  const items = tokens
    .slice(start, end)
    .filter((token) => token.type === "list")
    .flatMap((list) => list.items);
  return new Set(
    items.map(
      (item) => /^\*\*([A-Z]+\d+)\*\*/.exec(item.text)?.[1] ?? item.text
    )
  );
}

const checklist = checklistGaps();
const listed = statusGaps();
for (const id of checklist) {
  if (!listed.has(id))
    failures.push(
      `docs/STATUS.md: gap list is missing ${id} from SEVENS_RULES.md`
    );
}
for (const id of listed) {
  if (!checklist.has(id))
    failures.push(
      `docs/STATUS.md: gap "${id}" is not missing, differs or check in SEVENS_RULES.md`
    );
}
if (failures.length) {
  console.error(failures.join("\n"));
  process.exitCode = 1;
} else {
  console.log(
    `Checked ${documents} public Markdown files; links resolve and private references are untracked.`
  );
}
