import * as NodeModule from "node:module";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

/** The package's own folder, not its node_modules link: the guide lives beside `packages`. */
export const runtimeDirectory = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const packageFile = NodeModule.findPackageJSON("@t3tools/video-runtime", import.meta.url);
  if (packageFile === undefined) return undefined;
  return path.dirname(yield* fileSystem.realPath(packageFile));
}).pipe(Effect.orElseSucceed(() => undefined));
