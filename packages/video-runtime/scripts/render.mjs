import * as NodeFS from "node:fs";
import * as NodeHttp from "node:http";
import * as NodePath from "node:path";
import {
  ensureBrowser,
  openBrowser,
  renderMedia,
  renderStill,
  selectComposition,
} from "@remotion/renderer";

const bundled = process.env.T3CODE_DESKTOP_VIDEO_RUNTIME;
const root = bundled
  ? NodePath.join(bundled, "assets.asar")
  : NodePath.resolve(import.meta.dirname, "..");
const serveUrl = NodePath.join(root, "dist", "site");
const report = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);

function copyTree(source, target) {
  NodeFS.mkdirSync(target, { recursive: true });
  for (const entry of NodeFS.readdirSync(source, { withFileTypes: true })) {
    const from = NodePath.join(source, entry.name);
    const to = NodePath.join(target, entry.name);
    if (entry.isDirectory()) copyTree(from, to);
    else NodeFS.copyFileSync(from, to);
  }
}

function engineDirectory() {
  const engine = NodePath.join(bundled, "engine");
  if (NodeFS.existsSync(NodePath.join(engine, "browser"))) return engine;

  const archive = NodeFS.readdirSync(engine).find((file) => /^engine-[a-f0-9]+\.asar$/u.test(file));
  if (!archive) throw new Error("The video renderer's Windows engine is missing.");
  const cache = process.env.T3CODE_VIDEO_ENGINE_CACHE;
  const installed = NodePath.join(cache, NodePath.basename(archive, ".asar"));
  if (NodeFS.existsSync(installed)) return installed;

  NodeFS.mkdirSync(cache, { recursive: true });
  const staging = NodeFS.mkdtempSync(NodePath.join(cache, "part-"));
  try {
    for (const component of ["browser", "compositor"]) {
      copyTree(NodePath.join(engine, archive, component), NodePath.join(staging, component));
    }
    try {
      NodeFS.renameSync(staging, installed);
    } catch (error) {
      if (!NodeFS.existsSync(installed)) throw error;
    }
  } finally {
    NodeFS.rmSync(staging, { recursive: true, force: true });
  }
  return installed;
}

const STILL_SCALE = 0.5;
const STILLS_AT_ONCE = 4;
const files = [];
const server = NodeHttp.createServer((request, response) => {
  const path = files[Number(request.url.split("/").pop())];
  if (!path) return response.writeHead(404).end();
  const size = NodeFS.statSync(path).size;
  const range = /bytes=(\d*)-(\d*)/.exec(request.headers.range ?? "");
  const headers = { "access-control-allow-origin": "*", "accept-ranges": "bytes" };
  if (!range) {
    response.writeHead(200, { ...headers, "content-length": size });
    return NodeFS.createReadStream(path).pipe(response);
  }
  const start = range[1] ? Number(range[1]) : 0;
  const end = range[2] ? Number(range[2]) : size - 1;
  response.writeHead(206, {
    ...headers,
    "content-range": `bytes ${start}-${end}/${size}`,
    "content-length": end - start + 1,
  });
  NodeFS.createReadStream(path, { start, end }).pipe(response);
});
await new Promise((done) => server.listen(0, "127.0.0.1", done));

const served = (media) =>
  Object.fromEntries(
    Object.entries(media).map(([key, { path, ...file }]) => [
      key,
      { ...file, url: `http://127.0.0.1:${server.address().port}/${files.push(path) - 1}` },
    ]),
  );

const job = JSON.parse(NodeFS.readFileSync(process.argv[2], "utf8"));
const shown = { source: job.source, design: job.design, timeline: job.timeline };

let browser;
const stop = async () => {
  await browser?.close({ silent: true });
  server.close();
};
process.on("SIGTERM", () => void stop().finally(() => process.exit(143)));

try {
  const engine = bundled ? engineDirectory() : undefined;
  if (!engine) await ensureBrowser({ logLevel: "error" });
  const browserPath = engine && NodePath.join(engine, "browser", "chrome-headless-shell");
  browser = await openBrowser("chrome", {
    logLevel: "error",
    ...(browserPath
      ? { browserExecutable: NodeFS.existsSync(browserPath) ? browserPath : `${browserPath}.exe` }
      : {}),
  });
  const shared = {
    serveUrl,
    puppeteerInstance: browser,
    logLevel: "error",
    ...(engine ? { binariesDirectory: NodePath.join(engine, "compositor") } : {}),
  };
  const inputProps = { ...shown, media: served(job.media ?? {}) };
  const composition = await selectComposition({ ...shared, id: "look", inputProps });
  if (job.stills) {
    const waiting = [...job.stills];
    const drawNext = async () => {
      const still = waiting.shift();
      if (!still) return;
      const { frame, mark, media, out } = still;
      const props = { ...shown, media: served(media), ...(mark ? { mark } : {}) };
      await renderStill({
        ...shared,
        composition: { ...composition, props },
        inputProps: props,
        frame: Math.min(frame, composition.durationInFrames - 1),
        output: out,
        imageFormat: "png",
        scale: STILL_SCALE,
      });
      await drawNext();
    };
    await Promise.all(Array.from({ length: STILLS_AT_ONCE }, drawNext));
  } else {
    await renderMedia({
      ...shared,
      composition,
      inputProps,
      codec: "h264",
      pixelFormat: "yuv420p",
      enforceAudioTrack: true,
      outputLocation: job.out,
      onProgress: ({ progress }) => report({ progress: Math.round(progress * 1000) / 1000 }),
    });
  }
  report({ done: true });
} catch (error) {
  report({ error: error instanceof Error ? error.message : String(error) });
  process.exitCode = 1;
} finally {
  await stop();
}
