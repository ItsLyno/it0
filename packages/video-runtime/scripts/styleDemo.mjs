import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

const FRAMES = {
  vertical: { width: 1080, height: 1920 },
  horizontal: { width: 1920, height: 1080 },
};

export function demoVersion(root, folder, format) {
  const demo = NodePath.join(root, "styles", "demo");
  const read = (...parts) => NodeFS.readFileSync(NodePath.join(...parts), "utf8");
  const shared = JSON.parse(read(demo, "timeline.json"));
  const mediaKey = "media/main/demo.mp4";
  const segment = {
    id: "demo",
    mediaKey,
    sourceStartMs: 0,
    sourceEndMs: shared.durationMs,
    atMs: 0,
    cropCenterXPermille: 500,
    zoom: { fromPermille: 1000, toPermille: 1000 },
    cutout: true,
  };
  return {
    source: read(folder, "look.tsx"),
    design: read(folder, "design.tsx"),
    timeline: { ...shared, ...FRAMES[format], segments: [segment] },
    media: {
      [mediaKey]: { kind: "video", path: NodePath.join(demo, `${format}.mp4`) },
      "person:demo": {
        kind: "video",
        path: NodePath.join(demo, `${format}-person.webm`),
        startsAtMs: 0,
      },
    },
  };
}

const CHECKED_MS = [0, 1300, 3000, 4700, 7600, 9800];
const FPS = 30;

function run(command, args) {
  return new Promise((done, fail) => {
    const child = NodeChildProcess.spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let problems = "";
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stderr.on("data", (chunk) => (problems += chunk));
    child.on("error", fail);
    child.on("close", (code) => {
      const event = out.split("\n").find((line) => line.startsWith('{"error"'));
      if (event) fail(new Error(JSON.parse(event).error));
      else if (code === 0) done();
      else fail(new Error(problems.slice(-2000) || `${command} stopped`));
    });
  });
}

const ffmpeg = (...args) =>
  run(process.env.T3CODE_VIDEO_FFMPEG ?? "ffmpeg", ["-v", "error", "-nostdin", "-y", ...args]);

async function render(root, work, job) {
  const file = NodePath.join(work, "job.json");
  NodeFS.writeFileSync(file, JSON.stringify(job));
  const scriptsRoot = process.env.T3CODE_DESKTOP_VIDEO_RUNTIME ?? root;
  await run(process.execPath, [NodePath.join(scriptsRoot, "scripts", "render.mjs"), file]);
}

const readStyle = (folder) =>
  JSON.parse(NodeFS.readFileSync(NodePath.join(folder, "style.json"), "utf8"));

const shownSize = (format) => (format === "vertical" ? "360:640" : "640:360");

export async function renderFrames(root, folder, work, target, format = readStyle(folder).format) {
  const { posterMs } = readStyle(folder);
  const { media, ...version } = demoVersion(root, folder, format);
  const times = [...new Set([...CHECKED_MS, posterMs])];
  const stills = times.map((ms) => ({
    ms,
    media,
    frame: Math.round((ms * FPS) / 1000),
    out: NodePath.join(work, `${ms}.png`),
  }));
  await render(root, work, { ...version, stills });
  for (const { ms, out } of stills) {
    if (!CHECKED_MS.includes(ms)) continue;
    const file = NodePath.join(target, `${ms}ms.jpg`);
    await ffmpeg("-i", out, "-q:v", "3", file);
  }
  await ffmpeg(
    "-i",
    NodePath.join(work, `${posterMs}.png`),
    "-vf",
    `scale=${shownSize(format)}`,
    "-q:v",
    "3",
    NodePath.join(folder, "poster.jpg"),
  );
}

export async function renderClip(root, folder, work) {
  const { format } = readStyle(folder);
  const movie = NodePath.join(work, "movie.mp4");
  const clip = NodePath.join(work, "clip.mp4");
  await render(root, work, { ...demoVersion(root, folder, format), out: movie });
  await ffmpeg(
    "-i",
    movie,
    "-an",
    "-vf",
    `scale=${shownSize(format)}:flags=lanczos,fps=24`,
    "-c:v",
    "libx264",
    "-preset",
    "slow",
    "-crf",
    "28",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    clip,
  );
  NodeFS.copyFileSync(clip, NodePath.join(folder, "clip.mp4"));
}
