import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

/** `name` in `directory`, numbered while another file has the name. */
export const unusedFile = Effect.fn("video.unusedFile")(function* (
  directory: string,
  name: string,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { name: stem, ext } = path.parse(name);
  for (let copy = 1; ; copy += 1) {
    const file = path.join(directory, copy === 1 ? name : `${stem} ${copy}${ext}`);
    if (!(yield* fileSystem.exists(file))) return file;
  }
});
