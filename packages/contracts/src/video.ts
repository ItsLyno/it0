import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import {
  IsoDateTime,
  NonNegativeInt,
  PositiveInt,
  ProjectId,
  ThreadId,
  TrimmedNonEmptyString,
} from "./baseSchemas.ts";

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
  refined: Schema.optionalKey(Schema.Boolean),
  refinedVersion: Schema.optionalKey(PositiveInt),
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

const TitleContent = Schema.Struct({ kind: Schema.Literal("title"), text: Schema.String });
const StatCardContent = Schema.Struct({
  kind: Schema.Literal("stat_card"),
  value: Schema.String,
  label: Schema.String,
});
const sceneFields = {
  kind: Schema.Literal("scene"),
  name: Id.annotate({ description: "The look draws the scene with its component of this name." }),
  layer: Schema.optionalKey(
    Schema.Literals(["front", "behind"]).annotate({
      description: "`behind` puts it between the background and the person. Default front.",
    }),
  ),
};

const VideoSceneStep = Schema.Union([
  Schema.Struct({
    id: Id,
    word: NonNegativeInt.annotate({ description: "Starts with this word of the segment." }),
  }),
  Schema.Struct({
    id: Id,
    afterMs: NonNegativeInt.annotate({ description: "Starts this long after the scene does." }),
  }),
]);

const pointsFields = {
  kind: Schema.Literal("points"),
  heading: Schema.optionalKey(Schema.String),
};
const VideoPoint = Schema.Union([
  Schema.Struct({
    text: Schema.String,
    word: NonNegativeInt.annotate({ description: "Arrives with this word of the segment." }),
  }),
  Schema.Struct({
    text: Schema.String,
    afterMs: NonNegativeInt.annotate({ description: "Arrives this long after the list does." }),
  }),
]);

export const VideoSlotContent = Schema.Union([
  TitleContent,
  StatCardContent,
  Schema.Struct({
    ...pointsFields,
    items: Schema.Array(VideoPoint)
      .check(Schema.isMinLength(1), Schema.isMaxLength(6))
      .annotate({ description: "One to six words each, in the order they are said." }),
  }),
  Schema.Struct({
    ...sceneFields,
    steps: Schema.Array(VideoSceneStep)
      .check(Schema.isMaxLength(12))
      .annotate({ description: "What changes in the scene, in order." }),
  }),
]);
export type VideoSlotContent = typeof VideoSlotContent.Type;

export const VideoSegmentRole = Schema.Literals(["hook", "body", "payoff"]);
export type VideoSegmentRole = typeof VideoSegmentRole.Type;

const WordIndex = NonNegativeInt.annotate({ description: "Index in the file's transcript." });
const segmentFields = {
  id: Id,
  mediaKey: VideoMediaKey,
  role: Schema.optionalKey(
    VideoSegmentRole.annotate({
      description: "What the segment does in the story: hook first, then body, payoff last.",
    }),
  ),
  cropCenterXPermille: Schema.optionalKey(
    Permille.annotate({
      description:
        "Where the person is across the source, 0 to 1000: the centre of the crop. Default 500.",
    }),
  ),
  zoom: Schema.optionalKey(VideoZoom),
  cutout: Schema.optionalKey(
    Schema.Boolean.annotate({
      description:
        "Cut the people out of the background, so graphics can go behind them. Takes about 3 s per second of footage; set it only where a scene needs it.",
    }),
  ),
  keepPauses: Schema.optionalKey(
    Schema.Boolean.annotate({
      description: "Long pauses are trimmed to a natural breath unless this is true.",
    }),
  ),
};
const SpokenSegment = Schema.Struct({
  ...segmentFields,
  firstWord: WordIndex,
  lastWord: WordIndex,
  cutWords: Schema.optionalKey(
    Schema.Array(NonNegativeInt).annotate({
      description: "Words inside the segment to drop: fillers, false starts, repeats.",
    }),
  ),
}).annotate({ description: "A run of spoken words, both ends included." });
const SilentSegment = Schema.Struct({
  ...segmentFields,
  sourceStartMs: NonNegativeInt,
  sourceEndMs: PositiveInt,
}).annotate({ description: "A stretch of footage without speech." });

const OverWords = Schema.Struct({
  segment: Id,
  firstWord: WordIndex,
  lastWord: WordIndex,
}).annotate({ description: "Shown while the segment speaks these words." });

const CutawayLayout = Schema.Literals(["fullscreen", "frame"]);
const Rect = Schema.Struct({
  x: NonNegativeInt,
  y: NonNegativeInt,
  width: PositiveInt,
  height: PositiveInt,
}).annotate({
  description: "Output pixels: 1080x1920, or 1920x1080 when the format is horizontal.",
});

const cutawayFields = {
  id: Id,
  mediaKey: VideoMediaKey,
  sourceStartMs: Schema.optionalKey(NonNegativeInt),
  layout: CutawayLayout,
  rect: Schema.optionalKey(Rect),
  zoom: Schema.optionalKey(VideoZoom),
};
const slotFields = { id: Id, content: VideoSlotContent };
const OutputTime = NonNegativeInt.annotate({ description: "Output time." });

export const VideoFormat = Schema.Literals(["vertical", "horizontal"]);
export type VideoFormat = typeof VideoFormat.Type;

export const VIDEO_FRAMES = {
  vertical: { width: VIDEO_WIDTH, height: VIDEO_HEIGHT },
  horizontal: { width: VIDEO_HEIGHT, height: VIDEO_WIDTH },
} as const satisfies Record<VideoFormat, { width: number; height: number }>;

const GradeFactor = Schema.Number.check(Schema.isBetween({ minimum: 0.5, maximum: 1.5 }));
export const VideoSfxCategory = Schema.Literals([
  "whoosh",
  "impact",
  "riser",
  "click",
  "pop",
  "typing",
  "notification",
  "error",
  "glitch",
  "accent",
  "misc",
]);
export type VideoSfxCategory = typeof VideoSfxCategory.Type;

export const VIDEO_SFX_IDS = [
  "hit",
  "whoosh",
  "air-whoosh",
  "quick-air-whoosh",
  "fast-cloth-whoosh",
  "swipe-ui-transition",
  "whoosh-for-whip-zoom",
  "big-whoosh-swipe",
  "reverse-whoosh",
  "sliding-trailer-whoosh",
  "deep-bass-thump",
  "hit-4",
  "distant-bass-boom",
  "muffled-sub-drop",
  "cinematic-braam",
  "metallic-riser-hit",
  "fast-ascend-riser",
  "cinematic-tension-riser",
  "airy-shimmer-riser",
  "white-noise-sweep",
  "cinematic-sub-drop",
  "ui-click",
  "mouse-click-crisp",
  "soft-ui-tap",
  "ui-toggle-switch-on",
  "ui-toggle-switch-off",
  "ui-submit-click",
  "modern-ui-hover",
  "tick-1",
  "short-pop",
  "bubble-pop-ui-tap",
  "clean-mouth-pop",
  "cartoon-pop-up-appearance",
  "champagne-cork-pop",
  "plop-2",
  "mechanical-keyboard-click",
  "soft-keyboard-click",
  "typewriter-ding",
  "bright-notification-chime",
  "phone-notification-chime",
  "confirm-ui-chime",
  "glass-ding",
  "two-tone-hint-chime",
  "clean-digital-error",
  "wrong-answer-buzzer",
  "error-beep",
  "digital-glitch-transition",
  "vhs-glitch",
  "sci-fi-glitch-blip",
  "finger-snap",
  "vinyl-rewind",
  "vinyl-scratch",
  "sparkle-1",
  "bah-dum-tss-sting",
  "camera-shutter-snap",
  "book-page-flip",
  "paper-rip",
  "cash-register-closing",
] as const;

export const SoundEffect = Schema.Literals(VIDEO_SFX_IDS);
export type SoundEffect = typeof SoundEffect.Type;

export const VideoSfxItem = Schema.Struct({
  id: SoundEffect,
  title: Schema.String,
  category: VideoSfxCategory,
  description: Schema.String,
  durationMs: PositiveInt,
  syncMs: NonNegativeInt,
});
export type VideoSfxItem = typeof VideoSfxItem.Type;

const sfxCommonFields = {
  sound: SoundEffect,
  volume: Schema.optionalKey(Fraction),
  align: Schema.optionalKey(
    Schema.Literals(["start", "peak"]).annotate({
      description:
        "`start` (default) plays the sound from the target time. `peak` shifts it earlier by its syncMs so the transient lands on the word or cut.",
    }),
  ),
};
const finishFields = {
  color: Schema.optionalKey(
    Schema.Struct({
      mood: TrimmedNonEmptyString.check(Schema.isMaxLength(120)),
      brightness: GradeFactor,
      contrast: GradeFactor,
      saturation: Schema.Number.check(Schema.isBetween({ minimum: 0, maximum: 2 })),
      warmth: Schema.Number.check(Schema.isBetween({ minimum: -1, maximum: 1 })),
    }).annotate({
      description:
        "Match the requested mood across all shots. Neutral brightness, contrast and saturation are 1. Warmth runs from -1 (cool) to 1 (warm), neutral 0.",
    }),
  ),
  music: Schema.optionalKey(
    Schema.Struct({
      mediaKey: VideoMediaKey,
      volume: Schema.optionalKey(Fraction),
    }).annotate({
      description:
        "Project audio matching the mood. Loops through the cut and ducks under speech. Default volume 0.28.",
    }),
  ),
};

export const VideoTimelineSpec = Schema.Struct({
  ...finishFields,
  sfx: Schema.optionalKey(
    Schema.Array(
      Schema.Union([
        Schema.Struct({ ...sfxCommonFields, segment: Id, word: WordIndex }),
        Schema.Struct({ ...sfxCommonFields, startMs: OutputTime }),
      ]),
    )
      .check(Schema.isMaxLength(200))
      .annotate({
        description:
          "Accent a spoken word by its source index or a cut at its output time. Use video_list_sfx to browse available sound IDs.",
      }),
  ),
  format: Schema.optionalKey(
    VideoFormat.annotate({
      description:
        "`vertical` 1080x1920 for Shorts, Reels and TikTok (default), `horizontal` 1920x1080 for YouTube.",
    }),
  ),
  segments: Schema.Array(Schema.Union([SpokenSegment, SilentSegment])).check(
    Schema.isMinLength(1),
    Schema.isMaxLength(400),
  ),
  cutaways: Schema.optionalKey(
    Schema.Array(
      Schema.Union([
        Schema.Struct({ ...cutawayFields, over: OverWords }),
        Schema.Struct({ ...cutawayFields, startMs: OutputTime, durationMs: PositiveInt }),
      ]),
    ).check(Schema.isMaxLength(200)),
  ),
  slots: Schema.optionalKey(
    Schema.Array(
      Schema.Union([
        Schema.Struct({ ...slotFields, over: OverWords }),
        Schema.Struct({
          ...slotFields,
          startMs: OutputTime,
          durationMs: PositiveInt.check(Schema.isGreaterThanOrEqualTo(VIDEO_MIN_SLOT_MS)),
        }),
      ]),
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
  cutout: Schema.optionalKey(Schema.Boolean),
  soundEndMs: Schema.optionalKey(
    NonNegativeInt.annotate({ description: "Source time; from here the picture is silent." }),
  ),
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

export const PlacedSlotContent = Schema.Union([
  TitleContent,
  StatCardContent,
  Schema.Struct({
    ...pointsFields,
    items: Schema.Array(Schema.Struct({ text: Schema.String, startMs: NonNegativeInt })),
  }),
  Schema.Struct({
    ...sceneFields,
    steps: Schema.Array(Schema.Struct({ id: Schema.String, startMs: NonNegativeInt })),
  }),
]);
export type PlacedSlotContent = typeof PlacedSlotContent.Type;

export const PlacedSlot = Schema.Struct({
  id: Schema.String,
  startMs: NonNegativeInt,
  endMs: NonNegativeInt,
  content: PlacedSlotContent,
});
export type PlacedSlot = typeof PlacedSlot.Type;

export const CompositionTimeline = Schema.Struct({
  ...finishFields,
  sfx: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        sound: SoundEffect,
        startMs: NonNegativeInt,
        endMs: PositiveInt,
        volume: Schema.optionalKey(Fraction),
      }),
    ),
  ),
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

/** A rough cut settles the story and the hook; the final dresses it. */
export const VideoStage = Schema.Literals(["rough", "final"]);
export type VideoStage = typeof VideoStage.Type;

export const VideoHookKind = Schema.Literals([
  "question",
  "provocation",
  "teaser",
  "context_headline",
]);
export type VideoHookKind = typeof VideoHookKind.Type;

const StoryText = TrimmedNonEmptyString.check(Schema.isMaxLength(500));

export const VideoStory = Schema.Struct({
  idea: StoryText.annotate({
    description: "The one thing a stranger takes away, in one sentence.",
  }),
  hookKind: VideoHookKind,
  hookScore: PositiveInt.check(Schema.isLessThanOrEqualTo(10)).annotate({
    description:
      "1-10, judged as a stranger scrolling a feed. At most 4 when it needs explaining or is a common saying.",
  }),
  hookReason: StoryText.annotate({
    description: "Why this opening holds, or where it is weak, in one sentence for the user.",
  }),
});
export type VideoStory = typeof VideoStory.Type;

export const VideoStyleId = TrimmedNonEmptyString.check(
  Schema.isMaxLength(64),
  Schema.isPattern(/^[a-z0-9][a-z0-9_-]*$/u),
);

export const VideoStyleCategory = Schema.Literals(["youtube", "talking-head", "shorts", "learned"]);
export type VideoStyleCategory = typeof VideoStyleCategory.Type;

export const VideoStyleInfo = Schema.Struct({
  name: TrimmedNonEmptyString.check(Schema.isMaxLength(60)),
  category: VideoStyleCategory,
  format: VideoFormat.annotate({
    description: "The format it was drawn for; every style works in both.",
  }),
  summary: TrimmedNonEmptyString.check(Schema.isMaxLength(300)),
  posterMs: NonNegativeInt,
  styleCoords: Schema.optionalKey(StyleCoords),
});
export type VideoStyleInfo = typeof VideoStyleInfo.Type;

export const VideoStyle = Schema.Struct({ id: VideoStyleId, ...VideoStyleInfo.fields });
export type VideoStyle = typeof VideoStyle.Type;

export const VideoStyleView = Schema.Struct({
  ...VideoStyle.fields,
  posterUrl: Schema.NullOr(Schema.String),
  clipUrl: Schema.NullOr(Schema.String),
});
export type VideoStyleView = typeof VideoStyleView.Type;

export const VideoStyleLearningJob = Schema.Struct({
  id: TrimmedNonEmptyString,
  label: TrimmedNonEmptyString,
  startedAt: IsoDateTime,
  status: Schema.Literals(["learning", "failed"]),
  error: Schema.NullOr(Schema.String),
});
export type VideoStyleLearningJob = typeof VideoStyleLearningJob.Type;

export const VideoStyleList = Schema.Struct({
  styles: Schema.Array(VideoStyleView),
  learning: Schema.Array(VideoStyleLearningJob).pipe(
    Schema.withDecodingDefaultKey(Effect.succeed([] as ReadonlyArray<VideoStyleLearningJob>)),
  ),
});
export type VideoStyleList = typeof VideoStyleList.Type;

export const VideoStyleInput = Schema.Struct({ id: VideoStyleId });

export const VideoLearnStyleSource = Schema.Union([
  Schema.Struct({
    url: Schema.String.check(Schema.isMaxLength(2_000), Schema.isPattern(/^https?:\/\/\S+$/iu)),
  }),
  Schema.Struct({
    fileName: TrimmedNonEmptyString.check(Schema.isMaxLength(255)),
  }),
]);
export type VideoLearnStyleSource = typeof VideoLearnStyleSource.Type;

export const VideoLearnStyleInput = Schema.Struct({
  source: VideoLearnStyleSource,
  threadId: Schema.optional(ThreadId),
  projectId: Schema.optional(ProjectId),
  cwd: Schema.optional(TrimmedNonEmptyString),
});
export type VideoLearnStyleInput = typeof VideoLearnStyleInput.Type;

export const VideoDismissLearningStyleInput = Schema.Struct({
  id: TrimmedNonEmptyString,
});
export type VideoDismissLearningStyleInput = typeof VideoDismissLearningStyleInput.Type;

export const VideoVersionMeta = Schema.Struct({
  version: PositiveInt,
  parentVersion: Schema.NullOr(PositiveInt),
  /** Versions saved before rough cuts existed have no stage and no story. */
  stage: VideoStage.pipe(Schema.withDecodingDefaultKey(Effect.succeed("final" as const))),
  story: Schema.NullOr(Schema.Struct({ ...VideoStory.fields, hookLine: Schema.String })).pipe(
    Schema.withDecodingDefaultKey(Effect.succeed(null)),
  ),
  lookSha: Sha256,
  designSha: Sha256,
  styleCoords: Schema.NullOr(StyleCoords),
  style: Schema.NullOr(VideoStyleId).pipe(Schema.withDecodingDefaultKey(Effect.succeed(null))),
  runId: Schema.NullOr(Schema.String).pipe(Schema.withDecodingDefaultKey(Effect.succeed(null))),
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
  /** Set once the picture can be shown; the transcript may still be on its way. */
  probe: Schema.NullOr(VideoProbe),
  status: Schema.Literals(["preparing", "ready", "failed"]),
  problem: Schema.NullOr(Schema.String),
  linked: Schema.optionalKey(Schema.Boolean),
});
export type VideoMediaFile = typeof VideoMediaFile.Type;

export const VideoExport = Schema.Union([
  Schema.Struct({
    version: PositiveInt,
    status: Schema.Literal("running"),
    progress: Fraction,
  }),
  Schema.Struct({
    version: PositiveInt,
    status: Schema.Literal("done"),
    /** Project-relative. */
    path: Schema.String,
  }),
  Schema.Struct({ version: PositiveInt, status: Schema.Literal("failed"), reason: Schema.String }),
]);
export type VideoExport = typeof VideoExport.Type;

const VideoFolderInput = Schema.Struct({ cwd: TrimmedNonEmptyString });

/** A video is a thread: its chats share the folder's footage, each with its own versions. */
export const VideoProjectInput = Schema.Struct({
  ...VideoFolderInput.fields,
  videoId: TrimmedNonEmptyString.check(Schema.isMaxLength(256)),
});
export type VideoProjectInput = typeof VideoProjectInput.Type;

export const VideoVersionInput = Schema.Struct({
  ...VideoProjectInput.fields,
  version: PositiveInt,
});
export type VideoVersionInput = typeof VideoVersionInput.Type;

export const VideoExportInput = Schema.Struct({
  ...VideoVersionInput.fields,
  /** Names the exported file. */
  title: Schema.String.check(Schema.isMaxLength(1_024)),
});

export const VideoMediaInput = Schema.Struct({
  ...VideoFolderInput.fields,
  mediaKey: VideoMediaKey,
});

export const VideoMediaFileName = TrimmedNonEmptyString.check(
  Schema.isMaxLength(255),
  Schema.isPattern(/^(?!\.)[^/\\]+$/u),
);

export const VideoMoveMediaInput = Schema.Struct({
  ...VideoMediaInput.fields,
  folder: Schema.NullOr(VideoMediaFolder),
  name: Schema.optionalKey(VideoMediaFileName),
});

export const VideoProject = Schema.Struct({
  versions: Schema.Array(VideoVersionMeta),
  media: Schema.Array(VideoMediaFile),
  exports: Schema.Array(VideoExport),
});
export type VideoProject = typeof VideoProject.Type;

export const VideoPreviewMedia = Schema.Struct({
  kind: VideoProbe.fields.kind,
  relativeUrl: Schema.String,
  filmstrip: Schema.NullOr(Schema.Struct({ ...VideoFilmstrip.fields, relativeUrl: Schema.String })),
});
export type VideoPreviewMedia = typeof VideoPreviewMedia.Type;

export const VideoVersionView = Schema.Struct({
  ...VideoVersion.fields,
  media: Schema.Record(Schema.String, VideoPreviewMedia),
  people: Schema.optionalKey(
    Schema.Record(
      Schema.String,
      Schema.Struct({ relativeUrl: Schema.String, startsAtMs: NonNegativeInt }),
    ),
  ),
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
  ...VideoFolderInput.fields,
  folder: VideoMediaFolder,
  name: VideoMediaFileName,
  sizeBytes: PositiveInt,
  sourcePath: Schema.optionalKey(TrimmedNonEmptyString.check(Schema.isMaxLength(4_096))),
});
export type VideoImportInput = typeof VideoImportInput.Type;

export const VideoImportResult = Schema.Struct({
  uploadUrl: Schema.NullOr(Schema.String),
  fileName: Schema.optionalKey(VideoMediaFileName),
});
export type VideoImportResult = typeof VideoImportResult.Type;

/**
 * Where a thread's footage lives. A thread without a project works in its own folder right under
 * the shared one. A git worktree holds no footage, because `media` is not committed.
 */
export function videoFolder(
  thread: { readonly worktreePath: string | null },
  project: { readonly workspaceRoot: string },
): string {
  const own = thread.worktreePath;
  const parent = own?.replace(/[\\/][^\\/]+[\\/]?$/u, "");
  return own !== null && parent === project.workspaceRoot ? own : project.workspaceRoot;
}

export class VideoError extends Schema.TaggedError<VideoError>()("VideoError", {
  code: Schema.Literals(["invalid", "not_found", "tool_missing", "no_default_model", "failed"]),
  message: Schema.String,
  cause: Schema.optional(Schema.Defect()),
}) {}
