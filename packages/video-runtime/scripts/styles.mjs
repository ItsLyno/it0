import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { renderClip, renderFrames } from "./styleDemo.mjs";

const AT_ONCE = 3;
const bundled = process.env.T3CODE_DESKTOP_VIDEO_RUNTIME;
const root = bundled
  ? NodePath.join(bundled, "assets.asar")
  : NodePath.resolve(import.meta.dirname, "..");
const library = NodePath.join(root, "styles");
const [mode, ...asked] = process.argv.slice(2);
const report = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);

const isStyle = (folder) => NodeFS.existsSync(NodePath.join(folder, "style.json"));
const folders =
  asked.length > 0
    ? asked.map((name) => (NodePath.isAbsolute(name) ? name : NodePath.join(library, name)))
    : NodeFS.readdirSync(library)
        .map((name) => NodePath.join(library, name))
        .filter(isStyle);

async function draw(folder) {
  const work = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "t3-video-style-"));
  try {
    if (mode === "clip") return await renderClip(root, folder, work);
    const frames = NodePath.join(folder, "frames");
    NodeFS.mkdirSync(frames, { recursive: true });
    await renderFrames(root, folder, work, frames);
  } finally {
    NodeFS.rmSync(work, { recursive: true, force: true });
  }
}

const waiting = [...folders];
await Promise.all(
  Array.from({ length: AT_ONCE }, async () => {
    for (let folder = waiting.shift(); folder; folder = waiting.shift()) {
      try {
        await draw(folder);
        report({ drawn: folder });
      } catch (error) {
        report({ error: `${NodePath.basename(folder)}: ${error.message}` });
        process.exitCode = 1;
      }
    }
  }),
);
report({ done: true });
