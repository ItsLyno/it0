import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import type { VideoMark, VideoProbe, VideoTimelineSpec } from "@t3tools/contracts/video";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

import * as VideoMedia from "./VideoMedia.ts";
import * as VideoRenderer from "./VideoRenderer.ts";
import * as VideoStudio from "./VideoStudio.ts";

const probe: VideoProbe = {
  kind: "video",
  width: 1920,
  height: 1080,
  fps: 30,
  durationMs: 10_000,
  hasAudio: true,
};
const take = (root: string): VideoMedia.IngestedMedia => ({
  probe,
  filmstrip: null,
  mediaKey: "media/main/take.mp4",
  file: `${root}/media/main/take.mp4`,
  previewFile: "",
  filmstripFile: "",
  audioFile: "",
  transcript: {
    language: null,
    words: [{ text: "Привет", startMs: 100, endMs: 600 }],
    pauses: [],
  },
});

const layerMedia = Layer.succeed(VideoMedia.VideoMedia, {
  list: () => Effect.succeed([]),
  find: (root: string, key: string) =>
    Effect.succeed(key === "media/main/take.mp4" ? Option.some(take(root)) : Option.none()),
  ingest: (root: string) => Effect.succeed(take(root)),
  extractFrame: () => Effect.void,
  cutClip: () => Effect.void,
});
const layerRenderer = Layer.effect(
  VideoRenderer.VideoRenderer,
  Effect.gen(function* () {
    const directory = (yield* VideoRenderer.runtimeDirectory) ?? "";
    return VideoRenderer.VideoRenderer.of({
      runtime: Effect.succeed(directory),
      renderStills: () => Effect.void,
      renderVideo: () => Effect.void,
    });
  }),
);
const layerStudio = VideoStudio.layer.pipe(
  Layer.provide(layerMedia),
  Layer.provide(layerRenderer),
  Layer.provideMerge(Layer.merge(NodeServices.layer, NodeCrypto.layer)),
);

const spec: VideoTimelineSpec = {
  segments: [{ id: "s1", mediaKey: "media/main/take.mp4", sourceStartMs: 0, sourceEndMs: 5_000 }],
};
const mark: VideoMark = {
  id: "m1",
  version: 1,
  kind: "point",
  x: 0.5,
  y: 0.5,
  timeMs: 700,
  note: "bigger",
  spokenWord: null,
};

const inProject = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: "t3-video-studio-" });
  return { root, studio: yield* VideoStudio.VideoStudio };
});

it.layer(layerStudio)("VideoStudio", (it) => {
  it.effect("a new version answers its marks and leaves the earlier one as it was", () =>
    Effect.gen(function* () {
      const { root, studio } = yield* inProject;
      yield* studio.writeVersion(root, {
        summary: "first",
        spec,
        styleCoords: { pace: 0.9, effects: 0.9 },
      });
      const first = yield* studio.readVersion(root, 1);
      const added = yield* studio.addMark(root, mark);

      const second = yield* studio.writeVersion(root, {
        summary: "bigger",
        designPreset: "editorial",
        markIds: ["m1"],
      });

      expect(added.mark.spokenWord).toBe("Привет");
      expect(second.meta).toMatchObject({
        version: 2,
        parentVersion: 1,
        styleCoords: { pace: 0.9, effects: 0.9 },
      });
      expect(yield* studio.readVersion(root, 1)).toEqual(first);
      expect(yield* studio.readVersion(root, 2)).toMatchObject({
        spec,
        look: first.look,
        marks: [{ id: "m1", note: "bigger" }],
      });
      expect((yield* studio.project(root)).versions.map(({ version }) => version)).toEqual([1, 2]);
    }).pipe(Effect.scoped),
  );

  it.effect("the guide gives an agent the workflow and both code references", () =>
    Effect.gen(function* () {
      const guide = yield* (yield* VideoStudio.VideoStudio).guide;

      expect(guide).toContain("video_render_qc");
      expect(guide).toContain("A look is one TSX file");
      expect(guide).toContain("A design system is one TSX module");
    }),
  );

  it.effect("a draft with a mistake is refused with its reason and saves nothing", () =>
    Effect.gen(function* () {
      const { root, studio } = yield* inProject;

      const badLook = yield* Effect.flip(
        studio.writeVersion(root, {
          summary: "",
          spec,
          look: "export default function Look() { return fetch('x'); }",
        }),
      );
      const badTimeline = yield* Effect.flip(
        studio.writeVersion(root, {
          summary: "",
          spec: { segments: [{ ...spec.segments[0]!, mediaKey: "media/main/gone.mp4" }] },
        }),
      );

      expect(badLook.message).toMatch(/^look: line 1: looks have no network/);
      expect(badTimeline.message).toContain("media/main/gone.mp4 is not ingested");
      expect((yield* studio.project(root)).versions).toEqual([]);
    }).pipe(Effect.scoped),
  );
});
