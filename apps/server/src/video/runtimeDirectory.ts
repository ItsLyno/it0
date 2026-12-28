import * as NodeModule from "node:module";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

export const runtimeDirectory = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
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
