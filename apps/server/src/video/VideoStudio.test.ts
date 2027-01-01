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
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import * as ServerConfig from "../config.ts";
import * as ProcessRunner from "../processRunner.ts";
import * as Ffmpeg from "./Ffmpeg.ts";
import * as PersonCutout from "./PersonCutout.ts";
import { runtimeDirectory } from "./runtimeDirectory.ts";
import * as VideoMedia from "./VideoMedia.ts";
import * as VideoRenderer from "./VideoRenderer.ts";
import * as VideoStudio from "./VideoStudio.ts";
import * as VideoStyles from "./VideoStyles.ts";
import * as VideoTranscriber from "./VideoTranscriber.ts";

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
                  missingSource: null,
                };
              }),
            ),
          ),
        ).pipe(Effect.map((files) => files.flat())),
      find: (root, key) => {
        if (key === "media/extras/bed.wav") {
          return Effect.succeedSome({
            ...take(root),
            mediaKey: key,
            probe: { ...probe, kind: "audio" as const },
            transcript: null,
          });
        }
        return Effect.succeed(
          key === "media/main/take.mp4" ? Option.some(take(root)) : Option.none(),
        );
      },
      ingest: (root, key) =>
        key.includes("broken")
          ? Effect.fail(failed)
          : key.includes("crash")
            ? Effect.die(new Error("boom"))
            : Effect.sync(() => {
                prepared.add(`${root}/${key}`);
                return take(root);
              }),
      extractFrame: () => Effect.void,
      cutClip: () => Effect.void,
      moveIndex: () => Effect.void,
      pruneCache: () => Effect.void,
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
      drawStyle: (folder, what) =>
        (what === "clip"
          ? fileSystem.writeFileString(`${folder}/clip.mp4`, "clip")
          : fileSystem
              .makeDirectory(`${folder}/frames`)
              .pipe(Effect.andThen(fileSystem.writeFileString(`${folder}/frames/0ms.jpg`, "0")))
        ).pipe(Effect.orDie),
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
  Layer.provideMerge(VideoStyles.layer),
  Layer.provide(Layer.mergeAll(layerMedia, layerRenderer, layerCutout)),
  Layer.provide(ServerConfig.layerTest("/", { prefix: "t3-video-styles-" })),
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
        summary: "rough",
        ...rough,
        styleCoords: { pace: 0.9, effects: 0.9 },
      });
      yield* studio.writeVersion(video("a"), {
        summary: "first",
        stage: "final",
      });
      const first = yield* studio.readVersion(video("a"), 1);
      const added = yield* studio.addMark(video("a"), mark);

      const second = yield* studio.writeVersion(video("a"), {
        summary: "bigger",
        stage: "final",
        style: "blue_desk",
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
        look: expect.stringContaining("Desk"),
        design: expect.stringContaining("#2347B8"),
        meta: { style: "blue_desk" },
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
        studio.writeVersion(place, { summary: "", style: "blue_desk" }),
      );
      const final = yield* studio.writeVersion(place, { summary: "", stage: "final" });

      expect(early.message).toBe("Start with a rough cut; the final is built on one.");
      expect(untold.message).toBe("A rough cut needs its story.");
      expect(dressed.message).toBe("A rough cut keeps the plain look; restyle it in the final.");
      expect(first.meta).toMatchObject({ stage: "rough", story: { hookLine: "Привет." } });
      expect(final.meta).toMatchObject({ stage: "final", story: first.meta.story });
    }).pipe(Effect.scoped),
  );

  it.effect(
    "saving a final deletes previous rough cuts and starts cleanly after existing finals",
    () =>
      Effect.gen(function* () {
        const { root, video, studio, fileSystem } = yield* inProject;
        const place = video("a");
        yield* studio.writeVersion(place, { summary: "r1", ...rough, runId: "run-rough" });
        yield* studio.writeVersion(place, { summary: "r2", ...rough, runId: "run-rough" });
        yield* studio.writeVersion(place, { summary: "r3", ...rough, runId: "run-rough" });
        expect((yield* studio.project(place)).versions.map(({ version }) => version)).toEqual([
          1, 2, 3,
        ]);

        const final = yield* studio.writeVersion(place, {
          summary: "final from r2",
          stage: "final",
          baseVersion: 2,
          style: "blue_desk",
          runId: "run-final-1",
        });

        expect(final.meta).toMatchObject({
          version: 1,
          parentVersion: null,
          stage: "final",
          style: "blue_desk",
          runId: "run-final-1",
        });
        expect(
          (yield* studio.project(place)).versions.map(({ version, stage }) => ({ version, stage })),
        ).toEqual([{ version: 1, stage: "final" }]);
        expect(yield* fileSystem.exists(`${root}/.studio/videos/a/versions/v2`)).toBe(false);
        expect(yield* fileSystem.exists(`${root}/.studio/videos/a/versions/v3`)).toBe(false);

        yield* studio.writeVersion(place, {
          summary: "r4",
          stage: "rough",
          ...rough,
          runId: "run-rough-2",
        });
        yield* studio.writeVersion(place, {
          summary: "r5",
          stage: "rough",
          ...rough,
          runId: "run-rough-2",
        });
        const secondFinal = yield* studio.writeVersion(place, {
          summary: "second final",
          stage: "final",
          baseVersion: 3,
          runId: "run-final-2",
        });

        expect(secondFinal.meta).toMatchObject({
          version: 2,
          parentVersion: null,
          stage: "final",
          runId: "run-final-2",
        });
        expect(
          (yield* studio.project(place)).versions.map(({ version, stage }) => ({ version, stage })),
        ).toEqual([
          { version: 1, stage: "final" },
          { version: 2, stage: "final" },
        ]);
      }).pipe(Effect.scoped),
  );

  it.effect(
    "refining a final in the same run replaces it in place while a new run creates the next version",
    () =>
      Effect.gen(function* () {
        const { root, video, studio, fileSystem } = yield* inProject;
        const place = video("a");
        yield* studio.writeVersion(place, { summary: "r1", ...rough, runId: "run-rough" });
        yield* studio.writeVersion(place, { summary: "r2", ...rough, runId: "run-rough" });

        const firstFinal = yield* studio.writeVersion(place, {
          summary: "initial final",
          stage: "final",
          baseVersion: 2,
          style: "blue_desk",
          runId: "run-final-1",
        });
        yield* fileSystem.makeDirectory(`${root}/.studio/videos/a/versions/v1/qc`, {
          recursive: true,
        });
        yield* fileSystem.writeFileString(
          `${root}/.studio/videos/a/versions/v1/qc/0ms.png`,
          "old-qc",
        );

        const refinedSameBase = yield* studio.writeVersion(place, {
          summary: "qc fix 1",
          stage: "final",
          baseVersion: 2,
          styleCoords: { pace: 0.7, effects: 0.6 },
          runId: "run-final-1",
        });
        const refinedLatest = yield* studio.writeVersion(place, {
          summary: "qc fix 2",
          runId: "run-final-1",
        });

        expect(firstFinal.meta.version).toBe(1);
        expect(refinedSameBase.meta).toMatchObject({
          version: 1,
          parentVersion: null,
          style: "blue_desk",
          styleCoords: { pace: 0.7, effects: 0.6 },
          runId: "run-final-1",
        });
        expect(refinedLatest.meta).toMatchObject({
          version: 1,
          parentVersion: null,
          summary: "qc fix 2",
          style: "blue_desk",
          styleCoords: { pace: 0.7, effects: 0.6 },
          runId: "run-final-1",
        });
        expect(yield* fileSystem.exists(`${root}/.studio/videos/a/versions/v1/qc/0ms.png`)).toBe(
          false,
        );
        expect((yield* studio.project(place)).versions.map(({ version }) => version)).toEqual([1]);

        yield* studio.addMark(place, mark);
        const nextTurn = yield* studio.writeVersion(place, {
          summary: "user revision pass 1",
          baseVersion: 1,
          markIds: ["m1"],
          runId: "run-final-2",
        });
        const nextTurnFix = yield* studio.writeVersion(place, {
          summary: "user revision qc fix",
          baseVersion: 2,
          runId: "run-final-2",
        });

        expect(nextTurn.meta).toMatchObject({ version: 2, parentVersion: 1, runId: "run-final-2" });
        expect(nextTurnFix.meta).toMatchObject({
          version: 2,
          parentVersion: 1,
          summary: "user revision qc fix",
          runId: "run-final-2",
        });
        expect((yield* studio.readVersion(place, 2)).marks).toMatchObject([
          { id: "m1", note: "bigger" },
        ]);
        expect((yield* studio.project(place)).versions.map(({ version }) => version)).toEqual([
          1, 2,
        ]);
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

      const edited = yield* studio.writeVersion(place, { summary: "", style: "blue_desk" });

      expect(edited.meta).toMatchObject({ version: 2, stage: "final", story: null });
    }).pipe(Effect.scoped),
  );

  it.effect("a learned style joins the catalog, dresses a video and can be taken out", () =>
    Effect.gen(function* () {
      const { video, studio } = yield* inProject;
      const styles = yield* VideoStyles.VideoStyles;
      const { design, look } = yield* styles.read("tiktok_raw");
      const before = yield* styles.list;
      const mine = {
        id: "my-look",
        name: "Мой стиль",
        summary: "Как у меня в ролике",
        format: "vertical",
        posterMs: 1_300,
        guide: "One idea.",
        styleCoords: { pace: 0.26, effects: 0.44 },
        look,
      } as const;

      const taken = yield* Effect.flip(styles.save({ ...mine, id: "blueprint", design }));
      const broken = yield* Effect.flip(styles.save({ ...mine, design: "export const a = 1;" }));
      const saved = yield* styles.save({ ...mine, design });
      const catalog = yield* styles.list;
      yield* studio.writeVersion(video("a"), { summary: "", ...rough });
      const final = yield* studio.writeVersion(video("a"), {
        summary: "",
        stage: "final",
        style: "my-look",
      });
      const shipped = yield* Effect.flip(styles.remove("blueprint"));
      yield* styles.remove("my-look");

      expect(taken.message).toContain("comes with the app");
      expect(broken.message).toContain("must export tokens");
      expect(saved.frames).toEqual([expect.stringMatching(/my-look\/frames\/0ms\.jpg$/u)]);
      expect(catalog).toHaveLength(before.length + 1);
      expect(catalog[0]).toMatchObject({ id: "my-look", category: "learned" });
      expect(final.meta.style).toBe("my-look");
      expect(final.meta.styleCoords).toEqual(mine.styleCoords);
      const override = { pace: 0.8, effects: 0.2 };
      const adjusted = yield* studio.writeVersion(video("a"), {
        summary: "Faster",
        styleCoords: override,
      });
      expect(adjusted.meta.styleCoords).toEqual(override);
      expect(shipped.message).toContain("Only styles learned");
      expect(yield* styles.list).toEqual(before);
    }).pipe(Effect.scoped),
  );

  it("the check draws the cover and everything put over the picture", () => {
    const shown = { id: "t", startMs: 1_000, endMs: 3_000 };
    const slots = [{ ...shown, content: { kind: "title", text: "Hi" } }] as const;

    expect(VideoStudio.qcTimes({ durationMs: 10_000, slots, cutaways: [] })).toEqual([
      0, 2_000, 5_000, 9_500,
    ]);
  });

  it("checks captions in gaps and keeps late graphics in a busy cut", () => {
    const slots = Array.from({ length: 36 }, (_, index) => ({
      id: String(index),
      startMs: 1_000 + index * 1_000,
      endMs: 2_000 + index * 1_000,
      content: { kind: "title", text: "Title" } as const,
    }));
    const times = VideoStudio.qcTimes({
      durationMs: 40_000,
      slots,
      cutaways: [],
      words: [{ text: "Opening", startMs: 200, endMs: 600 }],
    });
    expect(times.length).toBeLessThanOrEqual(24);
    expect(times).toEqual(expect.arrayContaining([0, 400, 36_500, 38_000]));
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

  it.effect("an open panel shows a version another process saved", () =>
    Effect.gen(function* () {
      const { video, studio } = yield* inProject;
      const elsewhere = yield* Effect.provide(VideoStudio.VideoStudio, layerStudio, {
        local: true,
      });
      yield* elsewhere.ensureLayout(video("a").root);
      const opened = yield* Deferred.make<void>();
      const shown = yield* studio.subscribe(video("a")).pipe(
        Stream.tap(() => Deferred.succeed(opened, undefined)),
        Stream.filter(({ versions }) => versions.length > 0),
        Stream.runHead,
        Effect.forkScoped,
      );
      yield* Deferred.await(opened);

      yield* elsewhere.writeVersion(video("a"), { summary: "saved elsewhere", ...rough });

      expect(Option.getOrThrow(yield* Fiber.join(shown)).versions).toMatchObject([
        { version: 1, summary: "saved elsewhere" },
      ]);
    }).pipe(Effect.scoped, Effect.timeout("4 seconds"), TestClock.withLive),
  );

  it.effect("footage in the folder prepares itself, and a file that cannot says why", () =>
    Effect.gen(function* () {
      const { root, studio, addFile } = yield* inProject;
      yield* addFile("media/main/take.mp4");
      yield* addFile("media/b-roll/broken.mp4");
      yield* addFile("media/b-roll/crash.mp4");

      const media = yield* mediaOnceSettled(studio, root).pipe(Effect.timeout("2 seconds"));

      expect(media).toMatchObject([
        { mediaKey: "media/main/take.mp4", status: "ready", problem: null },
        { mediaKey: "media/b-roll/broken.mp4", status: "failed", problem: "Not a video." },
        {
          mediaKey: "media/b-roll/crash.mp4",
          status: "failed",
          problem: "The file could not be prepared.",
        },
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

  it.effect("a final version keeps its soundtrack and grade when reopened or revised", () =>
    Effect.gen(function* () {
      const { root, video, studio, addFile } = yield* inProject;
      const place = video("sound");
      const music = { mediaKey: "media/extras/bed.wav" };
      const color = { mood: "Dusk", contrast: 1.1, brightness: 1, saturation: 0.9, warmth: 0.1 };
      yield* addFile(music.mediaKey);
      yield* studio.writeVersion(place, { summary: "", ...rough });
      yield* studio.writeVersion(place, {
        summary: "",
        stage: "final",
        spec: { ...spec, music, color, sfx: [{ sound: "hit", segment: "s1", word: 0 }] },
      });
      yield* studio.writeVersion(place, { summary: "New graphics", style: "blue_desk" });
      const saved = yield* studio.readVersion(place, 2);
      expect(saved.timeline).toMatchObject({ music, color, sfx: [{ sound: "hit" }] });
      expect(saved.sources.has(music.mediaKey)).toBe(true);
      const refused = yield* Effect.flip(studio.moveMedia(root, music.mediaKey, null));
      expect(refused.message).toContain("A saved version uses bed.wav");
      const silent = yield* studio.writeVersion(place, { summary: "Remove sound", spec });
      expect(silent.timeline.music).toBeUndefined();
      expect(silent.timeline.sfx).toBeUndefined();
    }).pipe(Effect.scoped),
  );

  it.effect("footage moves between folders until a saved version plays it", () =>
    Effect.gen(function* () {
      const { root, video, studio, addFile, fileSystem } = yield* inProject;
      yield* addFile("media/main/take.mp4");
      yield* addFile("media/main/desk.mp4");
      yield* studio.writeVersion(video("a"), { summary: "", ...rough });

      yield* studio.moveMedia(root, "media/main/desk.mp4", "b-roll");
      yield* studio.moveMedia(root, "media/b-roll/desk.mp4", "b-roll", "office");
      expect(yield* fileSystem.readDirectory(`${root}/media/b-roll`)).toEqual(["office.mp4"]);
      yield* studio.moveMedia(root, "media/b-roll/office.mp4", "b-roll", "Office.mp4");
      expect(yield* fileSystem.readDirectory(`${root}/media/b-roll`)).toEqual(["Office.mp4"]);
      yield* studio.moveMedia(root, "media/b-roll/Office.mp4", null);
      const refused = yield* Effect.flip(studio.moveMedia(root, "media/main/take.mp4", null));
      const refusedRename = yield* Effect.flip(
        studio.moveMedia(root, "media/main/take.mp4", "main", "renamed.mp4"),
      );

      expect(yield* fileSystem.readDirectory(`${root}/media/b-roll`)).toEqual([]);
      expect(yield* fileSystem.exists(`${root}/.studio/trash/Office.mp4`)).toBe(true);
      expect(refused.message).toBe("A saved version uses take.mp4, so it stays where it is.");
      expect(refusedRename.message).toBe("A saved version uses take.mp4, so it stays where it is.");
      expect(yield* fileSystem.exists(`${root}/media/main/take.mp4`)).toBe(true);
    }).pipe(Effect.scoped),
  );

  it.effect(
    "importLocal places same-volume files without duplicating and skips duplicates in place",
    () =>
      Effect.gen(function* () {
        const { root, studio, fileSystem } = yield* inProject;
        const outside = yield* fileSystem.makeTempDirectoryScoped({ prefix: "t3-video-src-" });
        const source = `${outside}/raw-take.mp4`;
        yield* fileSystem.writeFileString(source, "raw-video-bytes");

        const imported = yield* studio.importLocal({
          root,
          folder: "main",
          name: "raw-take.mp4",
          sizeBytes: "raw-video-bytes".length,
          sourcePath: source,
        });
        expect(Option.getOrUndefined(imported)).toBe("raw-take.mp4");
        expect(yield* fileSystem.readFileString(`${root}/media/main/raw-take.mp4`)).toBe(
          "raw-video-bytes",
        );

        const alreadyThere = yield* studio.importLocal({
          root,
          folder: "main",
          name: "raw-take.mp4",
          sizeBytes: "raw-video-bytes".length,
          sourcePath: `${root}/media/main/raw-take.mp4`,
        });
        expect(Option.getOrUndefined(alreadyThere)).toBe("raw-take.mp4");
        expect(yield* fileSystem.readDirectory(`${root}/media/main`)).toEqual(["raw-take.mp4"]);

        const wrongSize = yield* studio.importLocal({
          root,
          folder: "main",
          name: "raw-take.mp4",
          sizeBytes: 999,
          sourcePath: source,
        });
        expect(Option.isNone(wrongSize)).toBe(true);

        const nonMedia = `${outside}/notes.txt`;
        yield* fileSystem.writeFileString(nonMedia, "hello");
        const rejected = yield* studio.importLocal({
          root,
          folder: "main",
          name: "notes.txt",
          sizeBytes: 5,
          sourcePath: nonMedia,
        });
        expect(Option.isNone(rejected)).toBe(true);
      }).pipe(Effect.scoped),
  );

  it.effect("removing a symlink deletes only the link and leaves the original file untouched", () =>
    Effect.gen(function* () {
      const { root, studio, fileSystem } = yield* inProject;
      const outside = yield* fileSystem.makeTempDirectoryScoped({ prefix: "t3-video-ext-" });
      const original = `${outside}/external.mov`;
      yield* fileSystem.writeFileString(original, "external-bytes");
      yield* fileSystem.makeDirectory(`${root}/media/b-roll`, { recursive: true });
      yield* fileSystem.symlink(original, `${root}/media/b-roll/external.mov`);

      yield* studio.moveMedia(root, "media/b-roll/external.mov", null);

      expect(yield* fileSystem.readDirectory(`${root}/media/b-roll`)).toEqual([]);
      expect(yield* fileSystem.exists(`${root}/.studio/trash/external.mov`)).toBe(false);
      expect(yield* fileSystem.exists(original)).toBe(true);
    }).pipe(Effect.scoped),
  );
});

it.effect("masters a quiet recording to -14 LUFS", () =>
  Effect.gen(function* () {
    const ffmpeg = yield* Ffmpeg.Ffmpeg;
    const fileSystem = yield* FileSystem.FileSystem;
    const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: "t3-video-loudness-" });
    const source = `${root}/quiet.wav`;
    const target = `${root}/mastered.wav`;
    const toneMade = yield* ffmpeg
      .run([...Ffmpeg.flags("-f lavfi -i sine=frequency=997:duration=5 -af volume=-12dB"), source])
      .pipe(
        Effect.as(true),
        Effect.catchTags({
          VideoError: (error) =>
            error.code === "tool_missing" ? Effect.succeed(false) : Effect.fail(error),
        }),
      );
    if (!toneMade) return;

    yield* ffmpeg.normalizeLoudness({ source, target, filters: [], outputArgs: [] });

    const report = yield* ffmpeg.run([
      "-i",
      target,
      ...Ffmpeg.flags("-af ebur128=framelog=quiet -f null -"),
    ]);
    expect(Ffmpeg.parseIntegratedLoudness(report)).toBeCloseTo(-14, 0);
  }).pipe(
    Effect.scoped,
    Effect.provide(
      Ffmpeg.layer.pipe(Layer.provide(ProcessRunner.layer), Layer.provideMerge(NodeServices.layer)),
    ),
  ),
);

it("parses integrated loudness from an ebur128 summary", () => {
  expect(
    Ffmpeg.parseIntegratedLoudness(
      "Summary:\n\n  Integrated loudness:\n    I:         -26.4 LUFS\n",
    ),
  ).toBe(-26.4);
  expect(Ffmpeg.parseIntegratedLoudness("no summary here")).toBeUndefined();
});

it.effect("VideoMedia resumes from completed cache artifacts instead of restarting from zero", () =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem;
    const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: "t3-video-media-" });
    yield* fileSystem.makeDirectory(`${root}/media/b-roll`, { recursive: true });
    yield* fileSystem.writeFileString(`${root}/media/b-roll/clip.mov`, "clip-bytes");

    let normalizeCalls = 0;
    let proxyCalls = 0;
    const fakeFfmpeg = Layer.succeed(Ffmpeg.Ffmpeg, {
      probe: () => Effect.succeed(probe),
      normalizeLoudness: ({ target }) =>
        Effect.gen(function* () {
          normalizeCalls += 1;
          yield* fileSystem.writeFileString(target, "wav").pipe(Effect.orDie);
        }),
      run: (args) =>
        Effect.gen(function* () {
          const target = args.at(-1) ?? "";
          if (target.endsWith(".mp4")) {
            proxyCalls += 1;
            if (proxyCalls === 1) {
              return yield* new VideoError({ code: "failed", message: "interrupted" });
            }
          }
          yield* fileSystem.writeFileString(target, "ok").pipe(Effect.orDie);
          return "";
        }),
    });
    const fakeTranscriber = Layer.succeed(VideoTranscriber.VideoTranscriber, {
      transcribe: () => Effect.succeed({ language: null, words: [], pauses: [] }),
    });
    const mediaLayer = VideoMedia.layer.pipe(
      Layer.provide(Layer.mergeAll(fakeFfmpeg, fakeTranscriber)),
      Layer.provide(Layer.succeed(HostProcess.Platform, "linux")),
    );

    const media = yield* VideoMedia.VideoMedia.pipe(Effect.provide(mediaLayer));
    const first = yield* Effect.flip(media.ingest(root, "media/b-roll/clip.mov"));
    const second = yield* media.ingest(root, "media/b-roll/clip.mov");

    expect(first.message).toBe("interrupted");
    expect(second.probe).toEqual(probe);
    expect(normalizeCalls).toBe(1);
    expect(proxyCalls).toBe(2);
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

it.effect("VideoMedia prepares the preview in software when the Mac encoder refuses the clip", () =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem;
    const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: "t3-video-media-" });
    yield* fileSystem.makeDirectory(`${root}/media/b-roll`, { recursive: true });
    yield* fileSystem.writeFileString(`${root}/media/b-roll/clip.mov`, "clip-bytes");

    const encoders: Array<string | undefined> = [];
    const fakeFfmpeg = Layer.succeed(Ffmpeg.Ffmpeg, {
      probe: () => Effect.succeed(probe),
      normalizeLoudness: ({ target }) =>
        fileSystem.writeFileString(target, "wav").pipe(Effect.orDie),
      run: (args) =>
        Effect.gen(function* () {
          const target = args.at(-1) ?? "";
          if (target.endsWith(".mp4")) {
            const encoder = args[args.indexOf("-c:v") + 1];
            encoders.push(encoder);
            if (encoder === "h264_videotoolbox") {
              return yield* new VideoError({ code: "failed", message: "encoder refused" });
            }
          }
          yield* fileSystem.writeFileString(target, "ok").pipe(Effect.orDie);
          return "";
        }),
    });
    const fakeTranscriber = Layer.succeed(VideoTranscriber.VideoTranscriber, {
      transcribe: () => Effect.succeed({ language: null, words: [], pauses: [] }),
    });
    const mediaLayer = VideoMedia.layer.pipe(
      Layer.provide(Layer.mergeAll(fakeFfmpeg, fakeTranscriber)),
      Layer.provide(Layer.succeed(HostProcess.Platform, "darwin")),
    );

    const media = yield* VideoMedia.VideoMedia.pipe(Effect.provide(mediaLayer));
    const prepared = yield* media.ingest(root, "media/b-roll/clip.mov");

    expect(encoders).toEqual(["h264_videotoolbox", "libx264"]);
    expect(yield* fileSystem.readFileString(prepared.previewFile)).toBe("ok");
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

it.effect(
  "VideoMedia refines a cached unrefined transcript from audio-master.m4a without re-transcribing",
  () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: "t3-video-refine-" });
      yield* fileSystem.makeDirectory(`${root}/media/main`, { recursive: true });
      yield* fileSystem.writeFileString(`${root}/media/main/take.mov`, "take-bytes");

      let transcribeCalls = 0;
      const fakeFfmpeg = Layer.succeed(Ffmpeg.Ffmpeg, {
        probe: () => Effect.succeed({ ...probe, durationMs: 2_000 }),
        normalizeLoudness: ({ target }) =>
          fileSystem.writeFileString(target, "m4a").pipe(Effect.orDie),
        run: (args) => {
          const target = args.at(-1) ?? "";
          return target.endsWith(".f32")
            ? fileSystem
                .writeFile(target, makeSilentThenToneF32())
                .pipe(Effect.orDie, Effect.as(""))
            : fileSystem.writeFileString(target, "ok").pipe(Effect.orDie, Effect.as(""));
        },
      });
      const fakeTranscriber = Layer.succeed(VideoTranscriber.VideoTranscriber, {
        transcribe: () =>
          Effect.sync(() => {
            transcribeCalls += 1;
            return {
              language: null,
              words: [{ text: "Привет.", startMs: 100, endMs: 1_800 }],
              pauses: [],
            };
          }),
      });
      const mediaLayer = VideoMedia.layer.pipe(
        Layer.provide(Layer.mergeAll(fakeFfmpeg, fakeTranscriber)),
        Layer.provide(Layer.succeed(HostProcess.Platform, "linux")),
      );

      const media = yield* VideoMedia.VideoMedia.pipe(Effect.provide(mediaLayer));
      const first = yield* media.ingest(root, "media/main/take.mov");
      expect(first.transcript?.refined).toBeUndefined();
      expect(transcribeCalls).toBe(1);

      const second = yield* media.ingest(root, "media/main/take.mov");
      expect(transcribeCalls).toBe(1);
      expect(second.transcript?.refined).toBe(true);
      expect(second.transcript?.pauses).toEqual([{ startMs: 0, endMs: 600 }]);
      expect(second.transcript?.words[0]?.startMs).toBe(600);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

function makeSilentThenToneF32() {
  const sampleRate = 16_000;
  const totalSamples = sampleRate * 2;
  const samples = new Float32Array(totalSamples);
  const speechStart = Math.round(0.6 * sampleRate);
  for (let i = speechStart; i < totalSamples; i++) {
    samples[i] = 0.3 * Math.sin((2 * Math.PI * 440 * i) / sampleRate);
  }
  return new Uint8Array(samples.buffer);
}

it.effect("placeLocalMedia falls back from clone to hardlink to symlink across strategies", () =>
  Effect.gen(function* () {
    const calls: Array<string> = [];
    const symlinked = yield* VideoStudio.placeLocalMedia({
      clone: () =>
        Effect.sync(() => {
          calls.push("clone");
        }).pipe(Effect.andThen(Effect.fail("EXDEV"))),
      hardlink: () =>
        Effect.sync(() => {
          calls.push("hardlink");
        }).pipe(Effect.andThen(Effect.fail("EXDEV"))),
      symlink: () =>
        Effect.sync(() => {
          calls.push("symlink");
        }),
    });
    expect(symlinked).toBe("symlink");
    expect(calls).toEqual(["clone", "hardlink", "symlink"]);
  }),
);

it.effect("VideoMedia lists dangling symlinks without failing and prunes orphaned caches", () =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem;
    const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: "t3-video-links-" });
    const outside = yield* fileSystem.makeTempDirectoryScoped({ prefix: "t3-video-missing-" });
    const liveSource = `${outside}/live.mov`;
    const goneSource = `${outside}/gone.mov`;
    yield* fileSystem.writeFileString(liveSource, "live-bytes");
    yield* fileSystem.writeFileString(goneSource, "gone-bytes");
    yield* fileSystem.makeDirectory(`${root}/media/b-roll`, { recursive: true });
    yield* fileSystem.symlink(liveSource, `${root}/media/b-roll/live.mov`);
    yield* fileSystem.symlink(goneSource, `${root}/media/b-roll/gone.mov`);

    const audioArgs: Array<ReadonlyArray<string>> = [];
    const proxyArgs: Array<ReadonlyArray<string>> = [];
    const fakeFfmpeg = Layer.succeed(Ffmpeg.Ffmpeg, {
      probe: () => Effect.succeed(probe),
      normalizeLoudness: ({ target, outputArgs }) =>
        Effect.gen(function* () {
          audioArgs.push(outputArgs);
          yield* fileSystem.writeFileString(target, "m4a").pipe(Effect.orDie);
        }),
      run: (args) =>
        Effect.gen(function* () {
          const target = args.at(-1) ?? "";
          if (target.endsWith(".mp4")) proxyArgs.push(args);
          yield* fileSystem.writeFileString(target, "ok").pipe(Effect.orDie);
          return "";
        }),
    });
    const fakeTranscriber = Layer.succeed(VideoTranscriber.VideoTranscriber, {
      transcribe: () => Effect.succeed({ language: null, words: [], pauses: [] }),
    });
    const mediaLayer = VideoMedia.layer.pipe(
      Layer.provide(Layer.mergeAll(fakeFfmpeg, fakeTranscriber)),
      Layer.provide(Layer.succeed(HostProcess.Platform, "linux")),
    );

    const media = yield* VideoMedia.VideoMedia.pipe(Effect.provide(mediaLayer));
    const live = yield* media.ingest(root, "media/b-roll/live.mov");
    const gone = yield* media.ingest(root, "media/b-roll/gone.mov");

    expect(live.audioFile.endsWith("audio-master.m4a")).toBe(true);
    expect(audioArgs[0]).toContain("aac");
    expect(proxyArgs[0]).toContain("28");

    yield* fileSystem.remove(goneSource);
    const listed = yield* media.list(root);
    expect(listed).toEqual([
      expect.objectContaining({
        mediaKey: "media/b-roll/gone.mov",
        linked: true,
        missingSource: goneSource,
        isPrepared: false,
      }),
      expect.objectContaining({
        mediaKey: "media/b-roll/live.mov",
        linked: true,
        missingSource: null,
        isPrepared: true,
      }),
    ]);

    yield* media.pruneCache(root);
    expect(yield* fileSystem.exists(gone.previewFile)).toBe(true);

    yield* fileSystem.rename(`${root}/media/b-roll/live.mov`, `${root}/media/b-roll/renamed.mov`);
    yield* media.moveIndex(root, "media/b-roll/live.mov", "media/b-roll/renamed.mov");
    const renamed = yield* media.find(root, "media/b-roll/renamed.mov");
    expect(Option.isSome(renamed)).toBe(true);

    yield* fileSystem.remove(`${root}/media/b-roll/gone.mov`);
    yield* media.pruneCache(root);
    expect(yield* fileSystem.exists(gone.previewFile)).toBe(false);
    expect(yield* fileSystem.exists(live.previewFile)).toBe(true);
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);
