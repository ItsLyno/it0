import { createPackage, statFile } from "@electron/asar";
// oxlint-disable-next-line effecttsgo/node-builtin-import -- Digest requires the full archive in memory.
import * as NodeCrypto from "node:crypto";
import * as HostProcess from "@t3tools/shared/HostProcess";
import { resolveSpawnCommand } from "@t3tools/shared/shell";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import videoRuntimePackage from "../../packages/video-runtime/package.json" with { type: "json" };

const ffmpegVersion = "9.1";
const ffmpegMac = "https://ffmpeg.martin-riedl.de/download/macos/arm64/1795207104_9.1";
const ytDlpVersion = "2026.12.12";
const ytDlpRelease = `https://github.com/yt-dlp/yt-dlp/releases/download/${ytDlpVersion}`;
const remotionVersion = "4.0.549";
const chromiumVersion = "158.0.8127.2";
const windowsFfmpegBuild = `ffmpeg-${ffmpegVersion}-essentials_build`;

export function desktopVideoTarget(platform: string, arch: string | undefined) {
  if (platform === "mac" && arch === "arm64") return "mac";
  if (platform === "win" && arch === "x64") return "win";
  return undefined;
}

type VideoTarget = NonNullable<ReturnType<typeof desktopVideoTarget>>;

class DesktopVideoRuntimeError extends Schema.TaggedError<DesktopVideoRuntimeError>()(
  "DesktopVideoRuntimeError",
  { message: Schema.String, cause: Schema.optionalKey(Schema.Defect()) },
) {}

const downloads = {
  mac: {
    browser: {
      url: `https://remotion.media/chromium-headless-shell-mac-arm64-${chromiumVersion}.zip?clear`,
      sha256: "8b7c8d0c0a04a7d32ade612b51ac9ae1aa7d674d9eb0bb6f794eee253b835a04",
    },
    compositor: {
      platform: "darwin-arm64",
      sha256: "9d9e909fb54ed9b757039cfa1cc001cd5825bff769a727732c353533a440ed1b",
    },
    ytDlp: {
      url: `${ytDlpRelease}/yt-dlp_macos`,
      sha256: "1f5896e8d8f6a29c97ce1b9831923284cbe852d086a52b9d7286065e5bbed619",
    },
  },
  win: {
    browser: {
      url: `https://remotion.media/chromium-headless-shell-win-x64-${chromiumVersion}.zip?clear`,
      sha256: "58afb19b136b32c36a9b879cedde3d8a05d0f5cfb2e60b6f17b7c0301e10299a",
    },
    compositor: {
      platform: "win32-x64-msvc",
      sha256: "d1ed2821d090369f64daa76431f3be938efd9499ec7c7d83bd85de4afd72fd5e",
    },
    ytDlp: {
      url: `${ytDlpRelease}/yt-dlp.exe`,
      sha256: "4ecf269cf8d492df9a1e5c8b52658a2b531bb18cb7739045229707fa3d8c76b6",
    },
  },
} as const;

const download = Effect.fn("desktopVideoRuntime.download")(function* (
  input: { readonly url: string; readonly sha256: string },
  destination: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* run(
    "curl",
    [
      "--fail",
      "--location",
      "--silent",
      "--show-error",
      "--retry",
      "2",
      "--retry-all-errors",
      "--connect-timeout",
      "15",
      "--max-time",
      "180",
      "--output",
      destination,
      input.url,
    ],
    path.dirname(destination),
  );
  const hash = NodeCrypto.createHash("sha256");
  yield* fs
    .stream(destination)
    .pipe(Stream.runForEach((chunk) => Effect.sync(() => hash.update(chunk))));
  if (hash.digest("hex") !== input.sha256) {
    return yield* new DesktopVideoRuntimeError({ message: `Checksum mismatch for ${input.url}` });
  }
}, Effect.timeout("5 minutes"));

const run = Effect.fn("desktopVideoRuntime.run")(function* (
  command: string,
  args: ReadonlyArray<string>,
  cwd: string,
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const spawn = yield* resolveSpawnCommand(command, args);
  const exitCode = yield* spawner.exitCode(
    ChildProcess.make(spawn.command, spawn.args, {
      cwd,
      shell: spawn.shell,
      stdin: "ignore",
      stdout: "inherit",
      stderr: "inherit",
    }),
  );
  if (exitCode !== 0) {
    return yield* new DesktopVideoRuntimeError({
      message: `${command} exited with code ${exitCode}`,
    });
  }
});

const pack = Effect.fn("desktopVideoRuntime.pack")(function* (source: string, archive: string) {
  yield* Effect.tryPromise({
    try: () => createPackage(source, archive),
    catch: (cause) =>
      new DesktopVideoRuntimeError({ message: `Could not create ${archive}`, cause }),
  });
});

export const stageDesktopVideoRuntime = Effect.fn("stageDesktopVideoRuntime")(function* (
  repoRoot: string,
  destination: string,
  target: VideoTarget,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const hostPlatform = yield* HostProcess.Platform;
  if (videoRuntimePackage.dependencies["@remotion/renderer"] !== remotionVersion) {
    return yield* new DesktopVideoRuntimeError({
      message: "Update the desktop video compositor and Chromium pins when updating Remotion.",
    });
  }
  const work = yield* fs.makeTempDirectoryScoped({ prefix: "t3-desktop-video-" });
  const videoPackage = path.join(repoRoot, "packages", "video-runtime");
  const bin = path.join(destination, "bin");
  const scripts = path.join(destination, "scripts");
  const assets = path.join(work, "assets");
  const engine = path.join(destination, "engine");
  const engineFiles = target === "mac" ? engine : path.join(work, "engine");
  const compositor = path.join(engineFiles, "compositor");
  for (const dir of [
    bin,
    scripts,
    engine,
    compositor,
    path.join(assets, "dist"),
    path.join(assets, "src", "kit"),
    path.join(assets, "skills"),
  ]) {
    yield* fs.makeDirectory(dir, { recursive: true });
  }

  const unpackZip = (archive: string, directory: string) =>
    hostPlatform === "win32"
      ? run("tar.exe", ["-xf", archive], directory)
      : run("unzip", ["-q", archive], directory);

  const files = downloads[target];
  const suffix = target === "win" ? ".exe" : "";
  const browserArchive = path.join(work, "browser.zip");
  const compositorArchive = path.join(work, "compositor.tgz");
  const compositorStem = `compositor-${files.compositor.platform}`;
  const downloader = path.join(bin, `yt-dlp${suffix}`);

  yield* Effect.all(
    [
      download(files.browser, browserArchive),
      download(
        {
          url: `https://registry.npmjs.org/@remotion/${compositorStem}/-/${compositorStem}-${remotionVersion}.tgz`,
          sha256: files.compositor.sha256,
        },
        compositorArchive,
      ),
      download(files.ytDlp, downloader),
      download(
        {
          url: `https://raw.githubusercontent.com/yt-dlp/yt-dlp/${ytDlpVersion}/LICENSE`,
          sha256: "7e12e5df4bae12cb21581ba157ced20e1986a0508dd10d0e8a4ab9a4cf94e85c",
        },
        path.join(assets, "LICENSE.yt-dlp.txt"),
      ),
    ],
    { concurrency: 4 },
  );

  yield* unpackZip(browserArchive, work);
  const browser = path.join(
    work,
    `chrome-headless-shell-${target === "mac" ? "mac-arm64" : "win64"}`,
  );
  yield* fs.remove(path.join(browser, "gen"), { recursive: true, force: true });
  yield* fs.copy(browser, path.join(engineFiles, "browser"));
  yield* run("tar", ["-xzf", compositorArchive, "--strip-components", "1"], compositor);

  if (target === "mac") {
    yield* Effect.forEach(
      [
        ["ffmpeg", "1f66e9a690a7f1c9e60b012379f8869c11818d1797f45b21dbb2f2564ba61ae1"],
        ["ffprobe", "6ef2df5f575042923a28537ab37adf936f28bf3e7b85de23a1447ed447ec1dbd"],
      ] as const,
      ([name, sha256]) =>
        Effect.gen(function* () {
          const archive = path.join(work, `${name}.zip`);
          yield* download({ url: `${ffmpegMac}/${name}.zip`, sha256 }, archive);
          yield* unpackZip(archive, bin);
        }),
      { concurrency: 2 },
    );
    yield* download(
      {
        url: `https://raw.githubusercontent.com/FFmpeg/FFmpeg/n${ffmpegVersion}/COPYING.GPLv3`,
        sha256: "8ceb4b9ee5adedde47b31e975c1d90c73ad27b6b165a1dcd80c7c545eb65b903",
      },
      path.join(assets, "LICENSE.FFmpeg.txt"),
    );
    yield* run(
      "xcrun",
      [
        "swiftc",
        "-O",
        "-swift-version",
        "5",
        "-parse-as-library",
        "-target",
        "arm64-apple-macos15.0",
        path.join(videoPackage, "native", "PersonMatte.swift"),
        "-o",
        path.join(bin, "person-matte"),
      ],
      repoRoot,
    );
    yield* fs.chmod(path.join(engineFiles, "browser", "chrome-headless-shell"), 0o755);
    for (const file of [downloader, path.join(bin, "ffmpeg"), path.join(bin, "ffprobe")]) {
      yield* fs.chmod(file, 0o755);
    }
  } else {
    const archive = path.join(work, "ffmpeg.zip");
    yield* download(
      {
        url: `https://github.com/GyanD/codexffmpeg/releases/download/${ffmpegVersion}/${windowsFfmpegBuild}.zip`,
        sha256: "b9bbbb3acece000cbeec994f856649354e52c773807841e78908374b24d658fd",
      },
      archive,
    );
    yield* unpackZip(archive, work);
    for (const name of ["ffmpeg.exe", "ffprobe.exe"]) {
      yield* fs.copyFile(path.join(work, windowsFfmpegBuild, "bin", name), path.join(bin, name));
    }
    yield* fs.copyFile(
      path.join(work, windowsFfmpegBuild, "LICENSE"),
      path.join(assets, "LICENSE.FFmpeg.txt"),
    );
    const key = files.browser.sha256.slice(0, 12) + files.compositor.sha256.slice(0, 12);
    yield* pack(engineFiles, path.join(engine, `engine-${key}.asar`));
  }

  yield* fs.writeFileString(
    path.join(assets, "THIRD-PARTY-NOTICES.txt"),
    [
      `FFmpeg and ffprobe (${ffmpegVersion}): https://ffmpeg.org`,
      `FFmpeg source: https://github.com/FFmpeg/FFmpeg/tree/n${ffmpegVersion}`,
      `FFmpeg build: ${target === "mac" ? ffmpegMac : "https://www.gyan.dev/ffmpeg/builds/"}`,
      `yt-dlp (${ytDlpVersion}): https://github.com/yt-dlp/yt-dlp/tree/${ytDlpVersion}`,
      `Remotion (${remotionVersion}) and headless Chromium (${chromiumVersion}): https://github.com/remotion-dev/remotion`,
      `SoundKit SFX (CC0 1.0): https://github.com/soundza/soundkit`,
      "",
    ].join("\n"),
  );
  yield* run("node", ["scripts/build.mjs", scripts], videoPackage);
  for (const folder of ["looks", "designs", "styles", "sfx"]) {
    yield* fs.copy(path.join(videoPackage, folder), path.join(assets, folder));
  }
  yield* fs.copy(
    path.join(repoRoot, "skills", "video-editor"),
    path.join(assets, "skills", "video-editor"),
  );
  for (const file of ["REFERENCE.md", "DESIGN_REFERENCE.md"]) {
    const relative = path.join("src", "kit", file);
    yield* fs.copyFile(path.join(videoPackage, relative), path.join(assets, relative));
  }
  yield* fs.copyFile(
    path.join(videoPackage, "dist", "preview.js"),
    path.join(assets, "dist", "preview.js"),
  );
  const site = path.join(assets, "dist", "site");
  yield* fs.makeDirectory(site);
  for (const file of yield* fs.readDirectory(path.join(videoPackage, "dist", "site"))) {
    if (!file.endsWith(".map"))
      yield* fs.copy(path.join(videoPackage, "dist", "site", file), path.join(site, file));
  }
  yield* pack(assets, path.join(destination, "assets.asar"));
  yield* verifyDesktopVideoRuntime(destination, target);
}, Effect.scoped);

export const verifyDesktopVideoRuntime = Effect.fn("verifyDesktopVideoRuntime")(function* (
  directory: string,
  target: VideoTarget,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const suffix = target === "win" ? ".exe" : "";
  const required = [
    ...["ffmpeg", "ffprobe", "yt-dlp"].map((tool) => path.join("bin", tool + suffix)),
    path.join("scripts", "render.mjs"),
    path.join("scripts", "styles.mjs"),
    ...(target === "mac"
      ? ["bin/person-matte", "engine/browser/chrome-headless-shell", "engine/compositor/remotion"]
      : []),
  ];
  for (const file of required) {
    yield* fs.stat(path.join(directory, file));
  }
  yield* Effect.try({
    try: () => {
      const assets = path.join(directory, "assets.asar");
      for (const file of [
        "dist/preview.js",
        "dist/site/index.html",
        "looks/default.tsx",
        "designs/bold_creator.tsx",
        "sfx/air-whoosh.mp3",
        "sfx/LICENSE-AUDIO",
        "skills/video-editor/SKILL.md",
      ]) {
        statFile(assets, path.normalize(file));
      }
    },
    catch: (cause) =>
      new DesktopVideoRuntimeError({ message: `Incomplete video assets in ${directory}`, cause }),
  });
  if (target === "win") {
    const engine = path.join(directory, "engine");
    const archive = (yield* fs.readDirectory(engine)).find((file) =>
      /^engine-[a-f0-9]+\.asar$/u.test(file),
    );
    yield* Effect.try({
      try: () => {
        if (!archive) throw new Error("Missing renderer engine archive");
        for (const file of ["browser/chrome-headless-shell.exe", "compositor/remotion.exe"]) {
          statFile(path.join(engine, archive), path.normalize(file));
        }
      },
      catch: (cause) =>
        new DesktopVideoRuntimeError({
          message: `Incomplete Windows video engine in ${directory}`,
          cause,
        }),
    });
  }
});
