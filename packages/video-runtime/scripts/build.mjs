import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import { bundle } from "@remotion/bundler";
import * as esbuild from "esbuild";

const root = NodePath.resolve(import.meta.dirname, "..");
const dist = NodePath.join(root, "dist");
const stampFile = NodePath.join(dist, "stamp");

function sourceStamp() {
  const hash = NodeCrypto.createHash("sha256");
  for (const directory of ["src", "fonts", "scripts"]) {
    const names = NodeFS.readdirSync(NodePath.join(root, directory), { recursive: true });
    for (const name of names.map(String).toSorted()) {
      const file = NodePath.join(root, directory, name);
      const info = NodeFS.statSync(file);
      if (info.isFile()) hash.update(`${directory}/${name}\n`).update(NodeFS.readFileSync(file));
    }
  }
  return hash.update(NodeFS.readFileSync(NodePath.join(root, "package.json"))).digest("hex");
}

const stamp = sourceStamp();
const built = NodeFS.existsSync(stampFile) ? NodeFS.readFileSync(stampFile, "utf8") : "";
if (built !== stamp) {
  NodeFS.mkdirSync(dist, { recursive: true });
  NodeFS.rmSync(NodePath.join(dist, "site"), { recursive: true, force: true });
  await Promise.all([
    esbuild.build({
      entryPoints: [NodePath.join(root, "src/preview/main.tsx")],
      bundle: true,
      format: "iife",
      minify: true,
      loader: { ".ttf": "dataurl", ".woff2": "dataurl" },
      define: { "process.env.NODE_ENV": '"production"' },
      outfile: NodePath.join(dist, "preview.js"),
      logLevel: "error",
    }),
    bundle({
      entryPoint: NodePath.join(root, "src/entry.tsx"),
      outDir: NodePath.join(dist, "site"),
      webpackOverride: (config) => ({ ...config, devtool: false }),
      onProgress: () => {},
    }),
  ]);
  const siteBundle = NodePath.join(dist, "site", "bundle.js");
  NodeFS.writeFileSync(
    siteBundle,
    NodeFS.readFileSync(siteBundle, "utf8").replace(/^\/\/[#@] ?sourceMappingURL=.*$/gm, ""),
  );
  NodeFS.writeFileSync(stampFile, stamp);
}

const [, , desktopScripts] = process.argv;
if (desktopScripts) {
  await esbuild.build({
    entryPoints: [
      NodePath.join(root, "scripts/render.mjs"),
      NodePath.join(root, "scripts/styles.mjs"),
    ],
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node22",
    outdir: desktopScripts,
    outExtension: { ".js": ".mjs" },
    external: ["bufferutil", "utf-8-validate"],
    banner: {
      js: 'import {createRequire as createNodeRequire} from "node:module"; const require = createNodeRequire(import.meta.url);',
    },
  });
}
