import { VideoError, VideoStyleInfo, type VideoStyle } from "@t3tools/contracts/video";
import { checkDesign, compileLook } from "@t3tools/video-runtime/loader";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FiberMap from "effect/FiberMap";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import type * as PlatformError from "effect/PlatformError";
import * as PubSub from "effect/PubSub";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";

import * as ServerConfig from "../config.ts";
import { runtimeDirectory } from "./runtimeDirectory.ts";
import * as VideoRenderer from "./VideoRenderer.ts";

const CATEGORY_ORDER = ["learned", "youtube", "talking-head", "shorts"];
const StyleFile = Schema.fromJsonString(VideoStyleInfo);
const decodeInfo = Schema.decodeUnknownEffect(StyleFile);
const encodeInfo = Schema.encodeEffect(StyleFile);

export type ListedStyle = VideoStyle & {
  readonly posterFile: string | null;
  readonly clipFile: string | null;
};

export type StyleSource = VideoStyle & {
  readonly design: string;
  readonly look: string;
  readonly guide: string;
};

export class VideoStyles extends Context.Service<
  VideoStyles,
  {
    readonly list: Effect.Effect<ReadonlyArray<ListedStyle>, VideoError>;
    readonly changes: Stream.Stream<void>;
    readonly read: (id: string) => Effect.Effect<StyleSource, VideoError>;
    readonly save: (
      style: Omit<StyleSource, "category">,
    ) => Effect.Effect<{ readonly frames: ReadonlyArray<string> }, VideoError>;
    readonly remove: (id: string) => Effect.Effect<void, VideoError>;
  }
>()("t3/video/VideoStyles") {}

const make = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const renderer = yield* VideoRenderer.VideoRenderer;
  const { stateDir } = yield* ServerConfig.ServerConfig;
  const runtime = yield* runtimeDirectory;
  const clips = yield* FiberMap.make<string, void, VideoError>();
  const updates = yield* PubSub.unbounded<void>();
  const oneWrite = yield* Semaphore.make(1);
  const learned = path.join(stateDir, "video-styles");
  const shipped = runtime === undefined ? undefined : path.join(runtime, "styles");
  const notifyChanged = PubSub.publish(updates, undefined).pipe(Effect.asVoid);

  const readStyle = Effect.fnUntraced(function* (root: string, id: string) {
    const folder = path.join(root, id);
    const existing = (name: string) =>
      fileSystem.exists(path.join(folder, name)).pipe(
        Effect.map((isThere) => (isThere ? path.join(folder, name) : null)),
        Effect.orElseSucceed(() => null),
      );
    const info = yield* fileSystem
      .readFileString(path.join(folder, "style.json"))
      .pipe(Effect.flatMap(decodeInfo));
    return {
      id,
      ...info,
      posterFile: yield* existing("poster.jpg"),
      clipFile: yield* existing("clip.mp4"),
    } satisfies ListedStyle;
  });

  const stylesIn = Effect.fnUntraced(function* (root: string | undefined) {
    if (root === undefined) return [];
    const names = yield* fileSystem.readDirectory(root).pipe(Effect.orElseSucceed(() => []));
    const found = yield* Effect.forEach(
      names.filter((name) => !name.startsWith(".")).toSorted(),
      (name) => readStyle(root, name).pipe(Effect.option),
      { concurrency: 8 },
    );
    return found.flatMap(Option.toArray);
  });

  const list: VideoStyles["Service"]["list"] = Effect.all([
    stylesIn(learned),
    stylesIn(shipped),
  ]).pipe(
    Effect.map((all) =>
      all
        .flat()
        .toSorted(
          (a, b) => CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category),
        ),
    ),
    Effect.withSpan("VideoStyles.list"),
  );

  const isIn = (root: string | undefined, id: string) =>
    root === undefined
      ? Effect.succeed(false)
      : fileSystem
          .exists(path.join(root, id, "style.json"))
          .pipe(Effect.orElseSucceed(() => false));

  const read: VideoStyles["Service"]["read"] = Effect.fn("VideoStyles.read")(function* (id) {
    const root = (yield* isIn(shipped, id)) ? shipped : (yield* isIn(learned, id)) ? learned : null;
    if (!root) {
      return yield* new VideoError({
        code: "not_found",
        message: `There is no style "${id}"; video_list_styles lists them.`,
      });
    }
    return yield* Effect.gen(function* () {
      const { posterFile: _, clipFile: __, ...style } = yield* readStyle(root, id);
      const source = (name: string) => fileSystem.readFileString(path.join(root, id, name));
      const [design, look, guide] = yield* Effect.all([
        source("design.tsx"),
        source("look.tsx"),
        source("guide.md"),
      ]);
      return { ...style, design, look, guide };
    }).pipe(
      Effect.mapError(
        (cause) =>
          new VideoError({ code: "failed", message: `The style "${id}" is damaged.`, cause }),
      ),
    );
  });

  const save: VideoStyles["Service"]["save"] = Effect.fn("VideoStyles.save")(
    function* ({ id, design, look, guide, ...info }) {
      if (yield* isIn(shipped, id)) {
        return yield* invalid(`"${id}" comes with the app. Choose another id.`);
      }
      const checkedDesign = checkDesign(design);
      if (!checkedDesign.ok) return yield* invalid(`design: ${checkedDesign.error}`);
      const checkedLook = compileLook(look);
      if (!checkedLook.ok) return yield* invalid(`look: ${checkedLook.error}`);
      yield* fileSystem.makeDirectory(learned, { recursive: true });
      const partial = yield* fileSystem.makeTempDirectoryScoped({
        directory: learned,
        prefix: ".part-",
      });
      const style = yield* encodeInfo({ ...info, category: "learned" }).pipe(Effect.orDie);
      const files = {
        "style.json": style,
        "design.tsx": design,
        "look.tsx": look,
        "guide.md": guide,
      };
      yield* Effect.forEach(Object.entries(files), ([name, text]) =>
        fileSystem.writeFileString(path.join(partial, name), text),
      );
      yield* renderer.drawStyle(partial, "frames");
      const folder = path.join(learned, id);
      yield* FiberMap.remove(clips, id);
      yield* fileSystem.remove(folder, { recursive: true, force: true });
      yield* fileSystem.copy(partial, folder);
      yield* FiberMap.run(
        clips,
        id,
        renderer.drawStyle(folder, "clip").pipe(
          Effect.tap(() => notifyChanged),
          Effect.tapError((cause) => Effect.logWarning("A style clip was not drawn.", { cause })),
        ),
      );
      yield* notifyChanged;
      const frames = yield* fileSystem.readDirectory(path.join(folder, "frames"));
      return {
        frames: frames
          .toSorted((a, b) => Number.parseInt(a, 10) - Number.parseInt(b, 10))
          .map((name) => path.join(folder, "frames", name)),
      };
    },
    Effect.scoped,
    Effect.catchTags({ PlatformError: unwritable }),
    oneWrite.withPermits(1),
  );

  const remove: VideoStyles["Service"]["remove"] = Effect.fn("VideoStyles.remove")(
    function* (id) {
      if (!(yield* isIn(learned, id))) {
        return yield* invalid("Only styles learned on this environment can be removed.");
      }
      yield* FiberMap.remove(clips, id);
      yield* fileSystem.remove(path.join(learned, id), { recursive: true });
      yield* notifyChanged;
    },
    Effect.catchTags({ PlatformError: unwritable }),
    oneWrite.withPermits(1),
  );

  return VideoStyles.of({ list, changes: Stream.fromPubSub(updates), read, save, remove });
});

export const layer = Layer.effect(VideoStyles, make);

const invalid = (message: string) => new VideoError({ code: "invalid", message });

function unwritable(cause: PlatformError.PlatformError) {
  return Effect.fail(
    new VideoError({ code: "failed", message: "The style could not be written.", cause }),
  );
}
