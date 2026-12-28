import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

const __dirname = NodePath.dirname(NodeURL.fileURLToPath(import.meta.url));
const webDir = NodePath.resolve(__dirname, "..");
const srcDir = NodePath.join(webDir, "src");
const uixPath = NodePath.join(webDir, "node_modules/@iconify-json/uix-solid/icons.json");
const outFile = NodePath.join(srcDir, "icons/lucideUixSolid.tsx");

const uixData = JSON.parse(NodeFS.readFileSync(uixPath, "utf8"));
const uixIcons = uixData.icons;

const MANUAL_ALIASES = {
  activity: "heart-pulse",
  "app-window": "floating-window",
  "archive-x": "archive-box",
  "arrow-down-up": "swap-vertical",
  "arrow-right-left": "swap-horizontal",
  battery: "battery-full",
  blocks: "block",
  "book-marked": "book-bookmark",
  "book-open": "open-book",
  bot: "bot-happy",
  box: "cube",
  building: "office-building",
  "calendar-arrow-down": "calendar-check",
  "calendar-arrow-up": "calendar-check",
  "chart-no-axes-column": "chart-bar",
  "check-check": "check-double",
  "chevrons-down-up": "swap-vertical",
  "chevrons-left-right-ellipsis": "more-horizontal",
  "circle-alert": "alert-circle",
  "circle-arrow-up": "arrow-up-circle",
  "circle-check": "check-circle",
  "circle-dot-dashed": "circle-dot",
  "circle-help": "help-circle",
  "circle-slash": "slash-circle",
  "circle-stop": "stop-circle",
  "circle-x": "x-circle",
  "cloud-download": "download-cloud",
  "cloud-upload": "upload-cloud",
  "columns-2": "layout-columns",
  "corner-left-up": "corner-up-left",
  ellipsis: "more-horizontal",
  "file-search": "search-file",
  "file-spreadsheet": "file-csv",
  files: "file-copy",
  film: "film-strip",
  "fingerprint-pattern": "fingerprint",
  "flask-conical": "test-tube",
  "flask-conical-off": "test-tube",
  "fold-vertical": "minimize-2",
  "folder-search": "search-folder",
  "git-branch": "code-branch",
  "git-commit-horizontal": "code-commit",
  "git-commit": "code-commit",
  "git-merge": "code-merge",
  "git-pull-request-arrow": "code-pull-request",
  "git-pull-request-closed": "code-pull-request",
  "git-pull-request-draft": "code-pull-request",
  "grip-vertical": "drag-handle",
  languages: "language",
  "link-2-off": "link-broken",
  "list-checks": "check-circle",
  "list-filter": "filter",
  "list-todo": "check-square",
  "loader-circle": "loading",
  "memory-stick": "ram",
  "message-circle": "chat",
  "message-circle-question": "chat-question",
  "message-square-dashed": "comment-dots",
  "message-square": "comment-dots",
  "message-square-off": "comment-dots",
  "message-square-plus": "comment",
  "message-square-text": "chat-text",
  "message-square-warning": "alert-bubble",
  "messages-square": "chat",
  mic: "microphone",
  "mic-off": "microphone-off",
  "monitor-up": "monitor",
  "mouse-pointer-2": "cursor",
  "mouse-pointer-click": "cursor-click",
  "move-up-right": "arrow-up-right",
  music: "music-note",
  "octagon-alert": "alert-octagon",
  "octagon-x": "x-octagon",
  "package-plus": "package",
  palette: "paint-palette",
  "panel-bottom": "layout-panel-bottom",
  "panel-left-close": "sidebar-left-closed",
  "panel-right": "layout-panel-right",
  "panels-top-left": "layout-header-sidebar",
  paperclip: "attach",
  "pen-line": "compose-pen",
  pilcrow: "paragraph-mark",
  plug: "power-plug",
  "plug-2": "power-plug",
  presentation: "presentation-board",
  "radio-tower": "signal-tower",
  "rows-3": "layout-rows",
  scan: "code-scan",
  "scroll-text": "file-text",
  "shield-check": "check-shield",
  "smile-plus": "smile",
  "square-arrow-down-left": "arrow-down-left",
  "square-arrow-out-up-right": "external-link",
  "square-menu": "menu",
  "square-pen": "edit-square",
  "square-split-horizontal": "layout-columns",
  "square-split-vertical": "layout-rows",
  target: "crosshair",
  text: "align-left-text",
  "text-search": "search-text",
  "text-wrap": "code-wrap",
  ticket: "e-ticket",
  "trending-down": "trend-down",
  "trending-up": "trend-up",
  "triangle-alert": "alert-triangle",
  "unfold-vertical": "maximize-2",
  ungroup: "layers",
  "unlink-2": "link-broken",
  unplug: "plug-disconnected",
  "user-plus": "user-add",
  "user-round": "user",
  "user-round-x": "user-remove",
  "volume-2": "volume-high",
  workflow: "workflow-automation",
  "wrap-text": "code-wrap",
  xcircle: "x-circle",
  zap: "lightning-bolt",
};

function toKebab(name) {
  return name
    .replace(/Icon$/, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/([a-zA-Z])([0-9]+)/g, "$1-$2")
    .replace(/([0-9]+)([a-zA-Z])/g, "$1-$2")
    .toLowerCase();
}

function collectLucideImports(dir, out = new Set()) {
  for (const entry of NodeFS.readdirSync(dir, { withFileTypes: true })) {
    const full = NodePath.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "icons") continue;
      collectLucideImports(full, out);
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      const content = NodeFS.readFileSync(full, "utf8");
      const re = /import\s+(?:type\s+)?\{([^}]+)\}\s+from\s+["']lucide-react["']/g;
      let match;
      while ((match = re.exec(content))) {
        for (const part of match[1].split(",")) {
          const clean = part
            .trim()
            .replace(/^type\s+/, "")
            .split(/\s+as\s+/)[0]
            .trim();
          if (
            clean &&
            clean !== "LucideIcon" &&
            clean !== "LucideProps" &&
            clean !== "createLucideIcon"
          ) {
            out.add(clean);
          }
        }
      }
    }
  }
  return out;
}

function parsePathElements(body) {
  const paths = [];
  const pathRe = /<path\b([^>]*?)\/>/g;
  let match;
  let remaining = body;
  while ((match = pathRe.exec(body))) {
    const attrs = match[1];
    const dMatch = /\bd="([^"]+)"/.exec(attrs);
    if (!dMatch) return null;
    const fillRuleMatch = /\bfill-rule="([^"]+)"/.exec(attrs);
    paths.push(fillRuleMatch ? [dMatch[1], fillRuleMatch[1]] : [dMatch[1]]);
    remaining = remaining.replace(match[0], "");
  }
  if (remaining.trim().length > 0 || paths.length === 0) return null;
  return paths;
}

function resolveUixIcon(lucideName) {
  const kebab = toKebab(lucideName);
  const candidates = [MANUAL_ALIASES[kebab], kebab, kebab.replace(/-[0-9]+$/, "")].filter(Boolean);
  for (const candidate of candidates) {
    const icon = uixIcons[candidate];
    if (!icon) continue;
    const parsed = parsePathElements(icon.body);
    if (parsed) return { uixName: candidate, paths: parsed };
  }
  return null;
}

const usedNames = [...collectLucideImports(srcDir)].sort();
const resolved = [];
const unresolved = [];

for (const name of usedNames) {
  const hit = resolveUixIcon(name);
  if (hit) resolved.push({ lucideName: name, ...hit });
  else unresolved.push(name);
}

const glyphEntries = new Map();
for (const item of resolved) {
  if (!glyphEntries.has(item.uixName)) {
    glyphEntries.set(item.uixName, item.paths);
  }
}

const lines = [
  'import type { LucideIcon, LucideProps } from "lucide-react/original";',
  'export * from "lucide-react/original";',
  "",
  'type GlyphPath = readonly [d: string] | readonly [d: string, fillRule: "evenodd" | "nonzero"];',
  "",
  "function createUixSolidIcon(displayName: string, paths: readonly GlyphPath[]): LucideIcon {",
  "  function UixSolidIcon({",
  "    size = 24,",
  '    color = "currentColor",',
  "    strokeWidth: _strokeWidth,",
  "    absoluteStrokeWidth: _absoluteStrokeWidth,",
  "    className,",
  "    children,",
  "    ref,",
  "    ...props",
  "  }: LucideProps) {",
  "    return (",
  "      <svg",
  "        ref={ref}",
  '        xmlns="http://www.w3.org/2000/svg"',
  "        width={size}",
  "        height={size}",
  '        viewBox="0 0 24 24"',
  "        fill={color}",
  '        stroke="none"',
  '        aria-hidden={props["aria-label"] || props["aria-labelledby"] ? undefined : true}',
  "        className={className}",
  "        {...props}",
  "      >",
  "        {paths.map(([d, fillRule]) => (",
  "          <path key={d} d={d} fillRule={fillRule} clipRule={fillRule} />",
  "        ))}",
  "        {children}",
  "      </svg>",
  "    );",
  "  }",
  "  UixSolidIcon.displayName = displayName;",
  "  return UixSolidIcon as LucideIcon;",
  "}",
  "",
  "const UIX_GLYPHS = {",
  ...[...glyphEntries.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, paths]) => `  ${JSON.stringify(key)}: ${JSON.stringify(paths)},`),
  "} as const satisfies Record<string, readonly GlyphPath[]>;",
  "",
  ...resolved.map(
    ({ lucideName, uixName }) =>
      `export const ${lucideName} = createUixSolidIcon(${JSON.stringify(lucideName)}, UIX_GLYPHS[${JSON.stringify(uixName)}]);`,
  ),
  "",
];

NodeFS.mkdirSync(NodePath.dirname(outFile), { recursive: true });
NodeFS.writeFileSync(outFile, lines.join("\n"));

console.log(
  `Generated ${resolved.length}/${usedNames.length} UIX Solid icons (${glyphEntries.size} unique glyphs). Fallback to lucide-react: ${unresolved.length} (${unresolved.join(", ")})`,
);
