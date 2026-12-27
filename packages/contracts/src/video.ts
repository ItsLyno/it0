import * as Schema from "effect/Schema";

import { IsoDateTime, NonNegativeInt, PositiveInt, TrimmedNonEmptyString } from "./baseSchemas.ts";

export const VIDEO_FPS = 30;
export const VIDEO_WIDTH = 1080;
export const VIDEO_HEIGHT = 1920;
export const VIDEO_MIN_SLOT_MS = 2_000;
export const VIDEO_MEDIA_FOLDERS = ["main", "b-roll", "copy-this", "extras"] as const;

export const VideoMediaFolder = Schema.Literals(VIDEO_MEDIA_FOLDERS);
export type VideoMediaFolder = typeof VideoMediaFolder.Type;

export const VideoMediaKey = TrimmedNonEmptyString.check(
  Schema.isMaxLength(1_024),
  Schema.isPattern(
    /^media\/(?:main|b-roll|copy-this|extras)\/(?!.*(?:^|\/)\.{1,2}(?:\/|$))[^\\]+$/u,
  ),
).annotate({ description: "Project-relative path, such as media/main/take-1.mp4." });
export type VideoMediaKey = typeof VideoMediaKey.Type;

const Id = TrimmedNonEmptyString.check(
  Schema.isMaxLength(64),
  Schema.isPattern(/^[a-zA-Z0-9_-]+$/u),
);
const Permille = NonNegativeInt.check(Schema.isLessThanOrEqualTo(1_000));
const Fraction = Schema.Number.check(
  Schema.isGreaterThanOrEqualTo(0),
  Schema.isLessThanOrEqualTo(1),
);
const Sha256 = Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/u));
const VersionSummary = Schema.String.check(Schema.isMaxLength(2_000));
const SourceCode = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(200_000));

export const VideoWord = Schema.Struct({
  text: Schema.String,
  startMs: NonNegativeInt,
  endMs: NonNegativeInt,
});
export type VideoWord = typeof VideoWord.Type;

export const VideoPause = Schema.Struct({ startMs: NonNegativeInt, endMs: NonNegativeInt });
export type VideoPause = typeof VideoPause.Type;

export const VideoTranscript = Schema.Struct({
  language: Schema.NullOr(Schema.String),
  words: Schema.Array(VideoWord),
  pauses: Schema.Array(VideoPause),
});
export type VideoTranscript = typeof VideoTranscript.Type;

export const VideoProbe = Schema.Struct({
  kind: Schema.Literals(["video", "image", "audio"]),
  width: NonNegativeInt,
  height: NonNegativeInt,
  fps: Schema.Number,
  durationMs: NonNegativeInt,
  hasAudio: Schema.Boolean,
});
export type VideoProbe = typeof VideoProbe.Type;

export const VideoZoom = Schema.Struct({
  fromPermille: PositiveInt,
  toPermille: PositiveInt,
}).annotate({ description: "Scale across the shot in permille; 1000 is no zoom." });
export type VideoZoom = typeof VideoZoom.Type;

export const VideoSlotContent = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("title"), text: Schema.String }),
  Schema.Struct({
    kind: Schema.Literal("stat_card"),
    value: Schema.String,
    label: Schema.String,
  }),
]);
export type VideoSlotContent = typeof VideoSlotContent.Type;

const CutawayLayout = Schema.Literals(["fullscreen", "frame"]);
const Rect = Schema.Struct({
  x: NonNegativeInt,
  y: NonNegativeInt,
  width: PositiveInt,
  height: PositiveInt,
}).annotate({ description: "Output pixels in the 1080x1920 frame." });

export const VideoTimelineSpec = Schema.Struct({
  segments: Schema.Array(
    Schema.Struct({
      id: Id,
      mediaKey: VideoMediaKey,
      sourceStartMs: NonNegativeInt,
      sourceEndMs: PositiveInt,
      cropCenterXPermille: Schema.optionalKey(
        Permille.annotate({ description: "Horizontal centre of the 9:16 crop. Default 500." }),
      ),
      zoom: Schema.optionalKey(VideoZoom),
      keepPauses: Schema.optionalKey(
        Schema.Boolean.annotate({
          description: "Pauses over 350 ms are cut down to 140 ms unless this is true.",
        }),
      ),
    }),
  ).check(Schema.isMinLength(1), Schema.isMaxLength(400)),
  cutaways: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        id: Id,
        mediaKey: VideoMediaKey,
        sourceStartMs: Schema.optionalKey(NonNegativeInt),
        startMs: NonNegativeInt.annotate({ description: "Output time." }),
        durationMs: PositiveInt,
        layout: CutawayLayout,
        rect: Schema.optionalKey(Rect),
        zoom: Schema.optionalKey(VideoZoom),
      }),
    ).check(Schema.isMaxLength(200)),
  ),
  slots: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        id: Id,
        startMs: NonNegativeInt.annotate({ description: "Output time." }),
        durationMs: PositiveInt.check(Schema.isGreaterThanOrEqualTo(VIDEO_MIN_SLOT_MS)),
        content: VideoSlotContent,
      }),
    ).check(Schema.isMaxLength(200)),
  ),
});
export type VideoTimelineSpec = typeof VideoTimelineSpec.Type;

export const PlacedSegment = Schema.Struct({
  id: Schema.String,
  mediaKey: VideoMediaKey,
  sourceStartMs: NonNegativeInt,
  sourceEndMs: NonNegativeInt,
  atMs: NonNegativeInt,
  cropCenterXPermille: Permille,
  zoom: VideoZoom,
});
export type PlacedSegment = typeof PlacedSegment.Type;

export const PlacedCutaway = Schema.Struct({
  id: Schema.String,
  mediaKey: VideoMediaKey,
  sourceStartMs: NonNegativeInt,
  startMs: NonNegativeInt,
  endMs: NonNegativeInt,
  layout: CutawayLayout,
  rect: Rect,
  zoom: VideoZoom,
});
export type PlacedCutaway = typeof PlacedCutaway.Type;

export const PlacedSlot = Schema.Struct({
  id: Schema.String,
  startMs: NonNegativeInt,
  endMs: NonNegativeInt,
  content: VideoSlotContent,
});
export type PlacedSlot = typeof PlacedSlot.Type;

export const CompositionTimeline = Schema.Struct({
  fps: PositiveInt,
  width: PositiveInt,
  height: PositiveInt,
  durationMs: NonNegativeInt,
  segments: Schema.Array(PlacedSegment),
  cutaways: Schema.Array(PlacedCutaway),
  slots: Schema.Array(PlacedSlot),
  words: Schema.Array(VideoWord),
});
export type CompositionTimeline = typeof CompositionTimeline.Type;

export const StyleCoords = Schema.Struct({
  pace: Fraction.annotate({ description: "0 calmer, 1 faster." }),
  effects: Fraction.annotate({ description: "0 fewer effects, 1 more effects." }),
});
export type StyleCoords = typeof StyleCoords.Type;

export function styleLabel({ pace, effects }: StyleCoords) {
  const calm = pace < 1 / 3;
  const fast = pace > 2 / 3;
  if (effects > 2 / 3) return calm ? "Cinematic" : fast ? "Hype" : "Polished";
  if (effects < 1 / 3) return calm ? "Podcast" : fast ? "Jump-cut vlog" : "Balanced";
  return "Balanced";
}
export type StyleLabel = ReturnType<typeof styleLabel>;

const markBase = {
  id: Id,
  version: PositiveInt,
  timeMs: NonNegativeInt,
  note: Schema.String.check(Schema.isMaxLength(2_000)),
  spokenWord: Schema.NullOr(Schema.String),
} as const;

export const VideoMark = Schema.Union([
  Schema.Struct({ ...markBase, kind: Schema.Literal("point"), x: Fraction, y: Fraction }),
  Schema.Struct({
    ...markBase,
    kind: Schema.Literal("box"),
    box: Schema.Struct({ x: Fraction, y: Fraction, w: Fraction, h: Fraction }),
  }),
  Schema.Struct({ ...markBase, kind: Schema.Literal("range"), endTimeMs: NonNegativeInt }),
]);
export type VideoMark = typeof VideoMark.Type;

export const VideoVersionMeta = Schema.Struct({
  version: PositiveInt,
  parentVersion: Schema.NullOr(PositiveInt),
  lookSha: Sha256,
  designSha: Sha256,
  styleCoords: Schema.NullOr(StyleCoords),
  createdAt: IsoDateTime,
  summary: VersionSummary,
});
export type VideoVersionMeta = typeof VideoVersionMeta.Type;

export const VideoVersion = Schema.Struct({
  meta: VideoVersionMeta,
  spec: VideoTimelineSpec,
  timeline: CompositionTimeline,
  look: SourceCode,
  design: SourceCode,
  marks: Schema.Array(VideoMark),
});
export type VideoVersion = typeof VideoVersion.Type;

export const VideoFilmstrip = Schema.Struct({
  intervalMs: PositiveInt,
  frames: PositiveInt,
  columns: PositiveInt,
  rows: PositiveInt,
});
export type VideoFilmstrip = typeof VideoFilmstrip.Type;

export const VideoMediaFile = Schema.Struct({
  mediaKey: VideoMediaKey,
  folder: VideoMediaFolder,
  sizeBytes: NonNegativeInt,
  ingested: Schema.Boolean,
  probe: Schema.NullOr(VideoProbe),
});
export type VideoMediaFile = typeof VideoMediaFile.Type;

export const VideoExport = Schema.Union([
  Schema.Struct({
    version: PositiveInt,
    status: Schema.Literal("running"),
    progress: Fraction,
  }),
  Schema.Struct({ version: PositiveInt, status: Schema.Literal("done"), path: Schema.String }),
  Schema.Struct({ version: PositiveInt, status: Schema.Literal("failed"), reason: Schema.String }),
]);
export type VideoExport = typeof VideoExport.Type;

export const VideoProjectInput = Schema.Struct({ cwd: TrimmedNonEmptyString });
export type VideoProjectInput = typeof VideoProjectInput.Type;

export const VideoVersionInput = Schema.Struct({
  ...VideoProjectInput.fields,
  version: PositiveInt,
});
export type VideoVersionInput = typeof VideoVersionInput.Type;

export const VideoProject = Schema.Struct({
  isVideoProject: Schema.Boolean,
  versions: Schema.Array(VideoVersionMeta),
  media: Schema.Array(VideoMediaFile),
  exports: Schema.Array(VideoExport),
});
export type VideoProject = typeof VideoProject.Type;

export const VideoPreviewMedia = Schema.Struct({
  kind: Schema.Literals(["video", "image"]),
  relativeUrl: Schema.String,
  filmstrip: Schema.NullOr(Schema.Struct({ ...VideoFilmstrip.fields, relativeUrl: Schema.String })),
});
export type VideoPreviewMedia = typeof VideoPreviewMedia.Type;

export const VideoVersionView = Schema.Struct({
  ...VideoVersion.fields,
  media: Schema.Record(Schema.String, VideoPreviewMedia),
});
export type VideoVersionView = typeof VideoVersionView.Type;

export const VideoMarkInput = Schema.Struct({ ...VideoProjectInput.fields, mark: VideoMark });
export type VideoMarkInput = typeof VideoMarkInput.Type;

export const VideoMarkResult = Schema.Struct({
  mark: VideoMark,
  /** Project-relative, for the agent that reads the mark. */
  snapshotPath: Schema.String,
  snapshotUrl: Schema.String,
});
export type VideoMarkResult = typeof VideoMarkResult.Type;

export const VideoImportInput = Schema.Struct({
  ...VideoProjectInput.fields,
  folder: VideoMediaFolder,
  name: TrimmedNonEmptyString.check(Schema.isMaxLength(255), Schema.isPattern(/^(?!\.)[^/\\]+$/u)),
  sizeBytes: PositiveInt,
});
export type VideoImportInput = typeof VideoImportInput.Type;

export const VideoImportResult = Schema.Struct({ uploadUrl: Schema.String });
export type VideoImportResult = typeof VideoImportResult.Type;

export class VideoError extends Schema.TaggedError<VideoError>()("VideoError", {
  code: Schema.Literals(["invalid", "not_found", "tool_missing", "failed"]),
  message: Schema.String,
  cause: Schema.optional(Schema.Defect()),
}) {}
