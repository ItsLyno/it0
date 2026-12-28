import * as NodeModule from "node:module";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

export const bundledVideoDirectory = Effect.map(
  HostProcess.Environment,
  (env) => env.T3CODE_DESKTOP_VIDEO_RUNTIME,
);

export const bundledVideoTool = Effect.fnUntraced(function* (
  command: "ffmpeg" | "ffprobe" | "yt-dlp",
) {
  const directory = yield* bundledVideoDirectory;
  if (!directory) return undefined;
  const path = yield* Path.Path;
  const platform = yield* HostProcess.Platform;
  return path.join(directory, "bin", platform === "win32" ? `${command}.exe` : command);
});

export const runtimeDirectory = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const bundled = yield* bundledVideoDirectory;
  if (bundled) return path.join(bundled, "assets.asar");
  const packageFile = yield* Effect.sync(() => {
    try {
      return NodeModule.findPackageJSON("@t3tools/video-runtime", import.meta.url);
    } catch {
      return undefined;
    }
  });
  if (packageFile === undefined) return undefined;
  return path.dirname(yield* fileSystem.realPath(packageFile));
}).pipe(Effect.orElseSucceed(() => undefined));
