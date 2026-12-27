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

const serveUrl = NodePath.resolve(import.meta.dirname, "../dist/site");
const report = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);

function serve(files) {
  const server = NodeHttp.createServer((request, response) => {
    const path = files[Number(request.url.split("/").pop())];
    if (!path) return response.writeHead(404).end();
    const size = NodeFS.statSync(path).size;
    const range = /bytes=(\d*)-(\d*)/.exec(request.headers.range ?? "");
    if (!range) {
      response.writeHead(200, { "content-length": size, "accept-ranges": "bytes" });
      return NodeFS.createReadStream(path).pipe(response);
    }
    const start = range[1] ? Number(range[1]) : 0;
    const end = range[2] ? Number(range[2]) : size - 1;
    response.writeHead(206, {
      "content-range": `bytes ${start}-${end}/${size}`,
      "content-length": end - start + 1,
      "accept-ranges": "bytes",
    });
    NodeFS.createReadStream(path, { start, end }).pipe(response);
  });
  return new Promise((done) => server.listen(0, "127.0.0.1", () => done(server)));
}

const job = JSON.parse(NodeFS.readFileSync(process.argv[2], "utf8"));
const entries = Object.entries(job.media);
const server = await serve(entries.map(([, file]) => file.path));
const base = `http://127.0.0.1:${server.address().port}/media`;
const media = Object.fromEntries(
  entries.map(([key, { path: _, ...file }], index) => [key, { ...file, url: `${base}/${index}` }]),
);
const inputProps = { source: job.source, design: job.design, timeline: job.timeline, media };

let browser;
try {
  await ensureBrowser({ logLevel: "error" });
  browser = await openBrowser("chrome", { logLevel: "error" });
  const shared = { serveUrl, puppeteerInstance: browser, logLevel: "error" };
  const composition = await selectComposition({ ...shared, id: "look", inputProps });
  if (job.stills) {
    await Promise.all(
      job.stills.map(({ frame, mark, out }) => {
        const props = mark ? { ...inputProps, mark } : inputProps;
        return renderStill({
          ...shared,
          composition: { ...composition, props },
          inputProps: props,
          frame: Math.min(frame, composition.durationInFrames - 1),
          output: out,
          imageFormat: "png",
        });
      }),
    );
  } else {
    await renderMedia({
      ...shared,
      composition,
      inputProps,
      codec: "h264",
      pixelFormat: "yuv420p",
      outputLocation: job.out,
      onProgress: ({ progress }) => report({ progress: Math.round(progress * 1000) / 1000 }),
    });
  }
  report({ done: true });
} catch (error) {
  report({ error: error instanceof Error ? error.message : String(error) });
  process.exitCode = 1;
} finally {
  await browser?.close({ silent: true });
  server.close();
}
