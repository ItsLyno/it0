import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import {
  VIDEO_MEDIA_FOLDERS,
  VideoError,
  type VideoMark,
  type VideoMediaFile,
  type VideoProbe,
  type VideoStory,
  type VideoTimelineSpec,
} from "@t3tools/contracts/video";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";

import * as PersonCutout from "./PersonCutout.ts";
import { runtimeDirectory } from "./runtimeDirectory.ts";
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

const layerMedia = Layer.effect(
  VideoMedia.VideoMedia,
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem;
    const prepared = new Set<string>();
    const failed = new VideoError({ code: "failed", message: "Not a video." });
    return VideoMedia.VideoMedia.of({
      list: (root) =>
        Effect.forEach(VIDEO_MEDIA_FOLDERS, (folder) =>
          fileSystem.readDirectory(`${root}/media/${folder}`).pipe(
            Effect.orElseSucceed(() => []),
            Effect.map((names) =>
              names.map((name) => {
                const mediaKey = `media/${folder}/${name}`;
                const isPrepared = prepared.has(`${root}/${mediaKey}`);
                return {
                  mediaKey,
                  folder,
                  sizeBytes: 1,
                  probe: isPrepared ? probe : null,
                  isPrepared,
                };
              }),
            ),
          ),
        ).pipe(Effect.map((files) => files.flat())),
      find: (root, key) =>
        Effect.succeed(key === "media/main/take.mp4" ? Option.some(take(root)) : Option.none()),
      ingest: (root, key) =>
        key.includes("broken")
          ? Effect.fail(failed)
          : Effect.sync(() => {
              prepared.add(`${root}/${key}`);
              return take(root);
            }),
      extractFrame: () => Effect.void,
      cutClip: () => Effect.void,
    });
  }),
);
const layerRenderer = Layer.effect(
  VideoRenderer.VideoRenderer,
  Effect.gen(function* () {
    const directory = (yield* runtimeDirectory) ?? "";
    const fileSystem = yield* FileSystem.FileSystem;
    return VideoRenderer.VideoRenderer.of({
      runtime: Effect.succeed(directory),
      renderStills: () => Effect.void,
      renderVideo: (_version, target) =>
        fileSystem.writeFileString(target, "video").pipe(Effect.orDie),
    });
  }),
);
const layerCutout = Layer.succeed(PersonCutout.PersonCutout, {
  cut: (media, { startMs, endMs }) =>
    Effect.yieldNow.pipe(
      Effect.as({ path: `${media.mediaKey}@${startMs}-${endMs}`, startsAtMs: startMs }),
    ),
});
const layerStudio = VideoStudio.layer.pipe(
  Layer.provide(Layer.mergeAll(layerMedia, layerRenderer, layerCutout)),
  Layer.provideMerge(Layer.merge(NodeServices.layer, NodeCrypto.layer)),
);

const mediaKey = "media/main/take.mp4";
const spec: VideoTimelineSpec = {
  segments: [
    { id: "s1", mediaKey, role: "hook", firstWord: 0, lastWord: 0 },
    { id: "s2", mediaKey, role: "payoff", sourceStartMs: 2_000, sourceEndMs: 5_000 },
  ],
};
const story: VideoStory = {
  idea: "Приветствие",
  hookKind: "question",
  hookScore: 4,
  hookReason: "Слабое начало",
};
const rough = { story, spec };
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
  const video = (videoId: string) => ({ root, videoId });
  const addFile = Effect.fn(function* (mediaKey: string) {
    yield* fileSystem.makeDirectory(`${root}/${mediaKey.slice(0, mediaKey.lastIndexOf("/"))}`, {
      recursive: true,
    });
    yield* fileSystem.writeFileString(`${root}/${mediaKey}`, mediaKey);
  });
  return { root, video, addFile, fileSystem, studio: yield* VideoStudio.VideoStudio };
});

const mediaOnceSettled = (studio: VideoStudio.VideoStudio["Service"], root: string) =>
  studio.subscribe({ root, videoId: "a" }).pipe(
    Stream.map(({ media }) => media),
    Stream.filter((media) => media.every(({ status }) => status !== "preparing")),
    Stream.runHead,
    Effect.map(Option.getOrElse((): ReadonlyArray<VideoMediaFile> => [])),
  );

it.layer(layerStudio)("VideoStudio", (it) => {
  it.effect("a new version answers its marks and leaves the earlier one as it was", () =>
    Effect.gen(function* () {
      const { video, studio } = yield* inProject;
      yield* studio.writeVersion(video("a"), {
        summary: "first",
        ...rough,
        styleCoords: { pace: 0.9, effects: 0.9 },
      });
      const first = yield* studio.readVersion(video("a"), 1);
      const added = yield* studio.addMark(video("a"), mark);

      const second = yield* studio.writeVersion(video("a"), {
        summary: "bigger",
        stage: "final",
        designPreset: "editorial",
        markIds: ["m1"],
      });

      expect(added.mark.spokenWord).toBe("Привет.");
      expect(second.meta).toMatchObject({
        version: 2,
        parentVersion: 1,
        styleCoords: { pace: 0.9, effects: 0.9 },
      });
      expect(yield* studio.readVersion(video("a"), 1)).toEqual(first);
      expect(yield* studio.readVersion(video("a"), 2)).toMatchObject({
        spec,
        look: first.look,
        marks: [{ id: "m1", note: "bigger" }],
      });
      expect((yield* studio.project(video("a"))).versions.map(({ version }) => version)).toEqual([
        1, 2,
      ]);
    }).pipe(Effect.scoped),
  );

  it.effect("a final grows out of a rough cut and keeps its story", () =>
    Effect.gen(function* () {
      const { video, studio } = yield* inProject;
      const place = video("a");

      const early = yield* Effect.flip(
        studio.writeVersion(place, { summary: "", stage: "final", ...rough }),
      );
      const untold = yield* Effect.flip(studio.writeVersion(place, { summary: "", spec }));
      const first = yield* studio.writeVersion(place, { summary: "", ...rough });
      const dressed = yield* Effect.flip(
        studio.writeVersion(place, { summary: "", designPreset: "editorial" }),
      );
      const final = yield* studio.writeVersion(place, { summary: "", stage: "final" });

      expect(early.message).toBe("Start with a rough cut; the final is built on one.");
      expect(untold.message).toBe("A rough cut needs its story.");
      expect(dressed.message).toBe("A rough cut keeps the plain look; restyle it in the final.");
      expect(first.meta).toMatchObject({ stage: "rough", story: { hookLine: "Привет." } });
      expect(final.meta).toMatchObject({ stage: "final", story: first.meta.story });
    }).pipe(Effect.scoped),
  );

  it.effect("a version saved before rough cuts existed still opens and takes edits", () =>
    Effect.gen(function* () {
      const { root, video, studio, fileSystem } = yield* inProject;
      const place = video("a");
      yield* studio.writeVersion(place, { summary: "old", ...rough });
      const file = `${root}/.studio/videos/a/versions/v1/meta.json`;
      const { stage: _, story: __, ...old } = JSON.parse(yield* fileSystem.readFileString(file));
      yield* fileSystem.writeFileString(file, JSON.stringify(old));

      const edited = yield* studio.writeVersion(place, { summary: "", designPreset: "editorial" });

      expect(edited.meta).toMatchObject({ version: 2, stage: "final", story: null });
    }).pipe(Effect.scoped),
  );

  it("the check draws the cover and everything put over the picture", () => {
    const shown = { id: "t", startMs: 1_000, endMs: 3_000 };
    const slots = [{ ...shown, content: { kind: "title", text: "Hi" } }] as const;

    expect(VideoStudio.qcTimes({ durationMs: 10_000, slots, cutaways: [] })).toEqual([
      0, 2_000, 5_000, 9_500,
    ]);
  });

  it("the check draws a scene after every step has come in", () => {
    const slots = [
      {
        id: "sc",
        startMs: 1_000,
        endMs: 5_000,
        content: {
          kind: "scene",
          name: "weights",
          steps: [
            { id: "one", startMs: 1_500 },
            { id: "two", startMs: 1_900 },
            { id: "three", startMs: 4_000 },
          ],
        },
      },
    ] as const;

    expect(VideoStudio.qcTimes({ durationMs: 10_000, slots, cutaways: [] })).toEqual([
      0, 1_867, 2_500, 3_000, 4_600, 5_000, 9_500,
    ]);
  });

  it.effect("segments that ask for it get the person cut out, near ones in one clip", () =>
    Effect.gen(function* () {
      const { root, video, studio } = yield* inProject;
      const [hook, payoff] = spec.segments;
      if (!hook || !payoff) throw new Error("The spec has two segments.");
      const segments = [
        { ...hook, cutout: true },
        { ...payoff, cutout: true },
        { ...payoff, id: "s3" },
      ];
      yield* studio.writeVersion(video("a"), { summary: "", story, spec: { segments } });

      const people = yield* studio.people(root, yield* studio.readVersion(video("a"), 1));

      const clip = { path: "media/main/take.mp4@0-5000", startsAtMs: 0 };
      expect([...people]).toEqual([
        ["s1", clip],
        ["s2", clip],
      ]);
    }).pipe(Effect.scoped),
  );

  it.effect("asking again while the person is being cut out waits for the same clip", () =>
    Effect.gen(function* () {
      const { root, video, studio } = yield* inProject;
      const segments = spec.segments.map((segment) => ({ ...segment, cutout: true }));
      yield* studio.writeVersion(video("a"), { summary: "", story, spec: { segments } });
      const version = yield* studio.readVersion(video("a"), 1);

      const [first, second] = yield* Effect.all(
        [studio.people(root, version), studio.people(root, version)],
        { concurrency: "unbounded" },
      );

      expect(first.size).toBe(2);
      expect(second).toEqual(first);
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
      const { video, studio } = yield* inProject;

      yield* studio.writeVersion(video("a"), { summary: "", ...rough });
      const badLook = yield* Effect.flip(
        studio.writeVersion(video("a"), {
          summary: "",
          stage: "final",
          look: "export default function Look() { return fetch('x'); }",
        }),
      );
      const badTimeline = yield* Effect.flip(
        studio.writeVersion(video("a"), {
          summary: "",
          spec: { segments: [{ ...spec.segments[0]!, mediaKey: "media/main/gone.mp4" }] },
        }),
      );

      expect(badLook.message).toMatch(/^look: line 1: looks have no network/);
      expect(badTimeline.message).toContain("media/main/gone.mp4 is not ingested");
      expect((yield* studio.project(video("a"))).versions).toHaveLength(1);
    }).pipe(Effect.scoped),
  );

  it.effect("two chats in one project keep their own versions and exported files", () =>
    Effect.gen(function* () {
      const { root, video, studio, fileSystem } = yield* inProject;
      yield* studio.writeVersion(video("a"), { summary: "a1", ...rough });
      yield* studio.writeVersion(video("a"), { summary: "a2" });
      const other = yield* studio.writeVersion(video("thread:b"), { summary: "b1", ...rough });

      const first = yield* studio.exportVersion(video("a"), 1, "Launch: teaser");
      const second = yield* studio.exportVersion(video("thread:b"), 1, "Launch: teaser");

      expect(other.meta).toMatchObject({ version: 1, parentVersion: null });
      expect((yield* studio.project(video("a"))).versions).toHaveLength(2);
      expect(first).toBe("exports/Launch teaser v1.mp4");
      expect(second).toBe("exports/Launch teaser v1 2.mp4");
      expect(yield* fileSystem.exists(`${root}/${second}`)).toBe(true);
      expect((yield* studio.project(video("thread:b"))).exports).toEqual([
        { version: 1, status: "done", path: second },
      ]);
    }).pipe(Effect.scoped),
  );

  it.effect("footage in the folder prepares itself, and a file that cannot says why", () =>
    Effect.gen(function* () {
      const { root, studio, addFile } = yield* inProject;
      yield* addFile("media/main/take.mp4");
      yield* addFile("media/b-roll/broken.mp4");

      const media = yield* mediaOnceSettled(studio, root);

      expect(media).toMatchObject([
        { mediaKey: "media/main/take.mp4", status: "ready", problem: null },
        { mediaKey: "media/b-roll/broken.mp4", status: "failed", problem: "Not a video." },
      ]);
    }).pipe(Effect.scoped),
  );

  it.effect("a clip attached in the chat joins the footage once", () =>
    Effect.gen(function* () {
      const { root, studio, addFile, fileSystem } = yield* inProject;
      yield* addFile("sent.mov");
      const clip = { file: `${root}/sent.mov`, name: "IMG_1.MOV", mimeType: "video/quicktime" };

      yield* studio.adopt(root, clip);
      yield* studio.adopt(root, clip);
      yield* studio.adopt(root, { ...clip, name: "notes.pdf", mimeType: "application/pdf" });

      expect(yield* fileSystem.readDirectory(`${root}/media/main`)).toEqual(["IMG_1.MOV"]);
    }).pipe(Effect.scoped),
  );

  it.effect("footage moves between folders until a saved version plays it", () =>
    Effect.gen(function* () {
      const { root, video, studio, addFile, fileSystem } = yield* inProject;
      yield* addFile("media/main/take.mp4");
      yield* addFile("media/main/desk.mp4");
      yield* studio.writeVersion(video("a"), { summary: "", ...rough });

      yield* studio.moveMedia(root, "media/main/desk.mp4", "b-roll");
      yield* studio.moveMedia(root, "media/b-roll/desk.mp4", null);
      const refused = yield* Effect.flip(studio.moveMedia(root, "media/main/take.mp4", null));

      expect(yield* fileSystem.readDirectory(`${root}/media/b-roll`)).toEqual([]);
      expect(yield* fileSystem.exists(`${root}/.studio/trash/desk.mp4`)).toBe(true);
      expect(refused.message).toBe("A saved version uses take.mp4, so it stays where it is.");
      expect(yield* fileSystem.exists(`${root}/media/main/take.mp4`)).toBe(true);
    }).pipe(Effect.scoped),
  );
});
