import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import {
  CompositionTimeline,
  StyleCoords,
  VideoFormat,
  VideoMark,
  VideoMediaFile,
  VideoMediaKey,
  VideoPause,
  VideoProbe,
  VideoSfxCategory,
  VideoSfxItem,
  VideoStage,
  VideoStory,
  VideoStyle,
  VideoStyleId,
  VideoStyleInfo,
  VideoTimelineSpec,
  VideoVersionMeta,
} from "@t3tools/contracts/video";
import * as Schema from "effect/Schema";
import * as McpSchema from "effect/ai/McpSchema";
import * as Tool from "effect/ai/Tool";
import * as Toolkit from "effect/ai/Toolkit";

import * as ProjectStore from "../../../orchestration-v2/ProjectStore.ts";
import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";
import * as VideoReferences from "../../../video/VideoReferences.ts";
import * as VideoStudio from "../../../video/VideoStudio.ts";
import * as VideoStyles from "../../../video/VideoStyles.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";

const shared = {
  failure: OrchestratorMcpFailure,
  failureMode: "return" as const,
  dependencies: [
    McpInvocationContext.McpInvocationContext,
    ThreadManagementService.ThreadManagementService,
    ProjectStore.ProjectStoreV2,
    VideoStudio.VideoStudio,
    VideoStyles.VideoStyles,
    VideoReferences.VideoReferences,
  ],
};

const Version = VideoVersionMeta.fields.version;
const Code = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(200_000));

const GuideTool = Tool.make("video_guide", {
  ...shared,
  description:
    "Read first when asked to make, cut, restyle or fix a video (reel, short, рилс) in this project. Returns the editing workflow and the reference for look and design code.",
  success: Schema.Struct({ guide: Schema.String }),
})
  .annotate(Tool.Title, "Read video guide")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients);

const ListMediaTool = Tool.make("video_list_media", {
  ...shared,
  description:
    "List the footage of this project: media/main, media/b-roll, media/copy-this and media/extras. Clips the user attached in the chat are here too. Files prepare themselves; `failed` ones say why.",
  success: Schema.Struct({ media: Schema.Array(VideoMediaFile) }),
})
  .annotate(Tool.Title, "List video media")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients);

const IngestTool = Tool.make("video_ingest", {
  ...shared,
  description:
    "Prepare a file for editing: probe, 720p proxy, cleaned sound at -14 LUFS and a local transcript with word times. Cached per file. Long files answer `running`; call again until `ready`.",
  parameters: Schema.Struct({ mediaKey: VideoMediaKey }),
  success: Schema.Union([
    Schema.Struct({ status: Schema.Literal("running") }),
    Schema.Struct({
      status: Schema.Literal("ready"),
      probe: VideoProbe,
      words: Schema.Int,
    }),
  ]),
})
  .annotate(Tool.Title, "Prepare video media")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients);

const TranscriptTool = Tool.make("video_get_transcript", {
  ...shared,
  description:
    "Get the words of an ingested file, one phrase per line as `start-end | index:word index:word`, with `[pause Nms]` markers between lines where clean acoustic pauses occur, and its pauses array in source milliseconds. Segments, titles and cutaways refer to words by these indices; prefer cutting at `[pause ...]` boundaries.",
  parameters: Schema.Struct({ mediaKey: VideoMediaKey }),
  success: Schema.Struct({ transcript: Schema.String, pauses: Schema.Array(VideoPause) }),
})
  .annotate(Tool.Title, "Read video transcript")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients);

const ExtractFramesTool = Tool.make("video_extract_frames", {
  ...shared,
  description:
    "Save frames of an ingested file as pictures and return their paths. Open them to see the shot, or to study a copy-this reference.",
  parameters: Schema.Struct({
    mediaKey: VideoMediaKey,
    timesMs: Schema.Array(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))).check(
      Schema.isMinLength(1),
      Schema.isMaxLength(24),
    ),
  }),
  success: Schema.Struct({ frames: Schema.Array(Schema.String) }),
})
  .annotate(Tool.Title, "Extract video frames")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients);

const ListVersionsTool = Tool.make("video_list_versions", {
  ...shared,
  description:
    "List the saved versions of this chat's video, oldest first. Other chats in the project make their own videos.",
  success: Schema.Struct({ versions: Schema.Array(VideoVersionMeta) }),
})
  .annotate(Tool.Title, "List video versions")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients);

const ReadVersionTool = Tool.make("video_read_version", {
  ...shared,
  description:
    "Read a version: its timeline as written, the finished timeline, look and design code, and the marks it answered.",
  parameters: Schema.Struct({ version: Version }),
  success: Schema.Struct({
    meta: VideoVersionMeta,
    spec: VideoTimelineSpec,
    timeline: CompositionTimeline,
    look: Schema.String,
    design: Schema.String,
    marks: Schema.Array(VideoMark),
  }),
})
  .annotate(Tool.Title, "Read video version")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients);

const ListStylesTool = Tool.make("video_list_styles", {
  ...shared,
  description:
    "List the ready styles for a final video: hand-made ones for YouTube, talking heads and Shorts, and the ones learned from the user's references. Choose one before writing any look.",
  success: Schema.Struct({ styles: Schema.Array(VideoStyle) }),
})
  .annotate(Tool.Title, "List video styles")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients);

const ListSfxTool = Tool.make("video_list_sfx", {
  ...shared,
  description:
    "List the built-in CC0 sound effects (whooshes, clicks, pops, impacts, risers, notifications, errors, glitches, typing, camera shutters, paper rips) with their durations and peak syncMs. Use these IDs in timeline.sfx.",
  parameters: Schema.Struct({
    category: Schema.optionalKey(VideoSfxCategory),
  }),
  success: Schema.Struct({ sounds: Schema.Array(VideoSfxItem) }),
})
  .annotate(Tool.Title, "List sound effects")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients);

const StyleSourceFields = {
  design: Code.annotate({ description: "Design system TSX, the whole file." }),
  look: Code.annotate({ description: "Look TSX, the whole file." }),
  guide: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(6_000)).annotate({
    description:
      "Editing playbook. Give pacing and cuts, captions and type, motion and graphics, color and tone, then specific frame checks.",
  }),
};

const ReadStyleTool = Tool.make("video_read_style", {
  ...shared,
  description:
    "Read a video skill before planning the cut. Follow its editing guide, defaults and frame checks. Its design and look code can also be used for custom scenes.",
  parameters: Schema.Struct({ style: VideoStyleId }),
  success: Schema.Struct({ ...VideoStyle.fields, ...StyleSourceFields }),
})
  .annotate(Tool.Title, "Read video style")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients);

const StudyReferenceTool = Tool.make("video_study_reference", {
  ...shared,
  description:
    "Take a reference video apart to learn its style, from a link (YouTube, TikTok, Instagram and others) or a file of the project. Returns where it cuts, its main colours, sheets with one frame per shot and motion strips of ten frames, 83 ms apart, left to right. Open every picture. A download can answer `running`; call again until `ready`.",
  parameters: Schema.Struct({
    source: Schema.Union([
      Schema.Struct({
        url: Schema.String.check(Schema.isMaxLength(2_000), Schema.isPattern(/^https?:\/\/\S+$/iu)),
      }),
      Schema.Struct({ mediaKey: VideoMediaKey }),
    ]),
  }),
  success: Schema.Union([
    Schema.Struct({ status: Schema.Literal("running") }),
    Schema.Struct({
      status: Schema.Literal("ready"),
      mediaKey: Schema.String,
      format: VideoFormat,
      durationMs: Schema.Int,
      cutsMs: Schema.Array(Schema.Int),
      averageShotMs: Schema.Int,
      colors: Schema.Array(Schema.String),
      sheets: Schema.Array(
        Schema.Struct({ path: Schema.String, timesMs: Schema.Array(Schema.Int) }),
      ),
      strips: Schema.Array(Schema.Struct({ path: Schema.String, startMs: Schema.Int })),
    }),
  ]),
})
  .annotate(Tool.Title, "Study reference video")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients);

const SaveStyleTool = Tool.make("video_save_style", {
  ...shared,
  description:
    "Save a style learned from a reference to the user's catalog, for every project. It is drawn on a demo clip first and the frames are returned: compare them with the reference and save again under the same id until they match. A learned style with this id is replaced.",
  parameters: Schema.Struct({
    id: VideoStyleId,
    name: VideoStyleInfo.fields.name,
    summary: VideoStyleInfo.fields.summary.annotate({
      description: "One sentence for the catalog, in the user's language: what one sees.",
    }),
    format: VideoStyleInfo.fields.format,
    styleCoords: VideoStyleInfo.fields.styleCoords,
    posterMs: Schema.optionalKey(
      VideoStyleInfo.fields.posterMs.annotate({
        description: "Moment of the demo shown in the catalog. Default 1300, the title.",
      }),
    ),
    ...StyleSourceFields,
  }),
  success: Schema.Struct({ frames: Schema.Array(Schema.String) }),
})
  .annotate(Tool.Title, "Save video style")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients);

const WriteVersionTool = Tool.make("video_write_version", {
  ...shared,
  description:
    "Save the video version and show it to the user: first `rough` cuts (the story and the hook, in a plain look), then a `final` built on the rough cut the user chose. Saving a `final` removes the earlier rough cuts, and follow-up `final` saves in the same turn update that final version in place instead of creating extra versions. Fields left out come from the base version. Mistakes in the story, timeline or code are returned and nothing is saved; while people are being cut out, send the same version again. Read the returned script as someone who has not seen the footage.",
  parameters: Schema.Struct({
    summary: VideoVersionMeta.fields.summary.annotate({
      description: "What changed, in one or two sentences for the user.",
    }),
    stage: Schema.optionalKey(
      VideoStage.annotate({
        description: "Default: the stage of the base version; `rough` for the first one.",
      }),
    ),
    story: Schema.optionalKey(
      VideoStory.annotate({ description: "What this cut says and why its opening holds." }),
    ),
    timeline: Schema.optionalKey(
      VideoTimelineSpec.annotate({
        description:
          "The whole timeline. Preserve unchanged segments, cutaways, slots, color, music and sfx. Omitting a track removes it.",
      }),
    ),
    look: Schema.optionalKey(Code.annotate({ description: "Look TSX, the whole file." })),
    design: Schema.optionalKey(
      Code.annotate({ description: "Design system TSX, the whole file." }),
    ),
    style: Schema.optionalKey(
      VideoStyleId.annotate({
        description:
          "A style from video_list_styles. It brings its design and look; pass `look` as well when you add scenes to it.",
      }),
    ),
    baseVersion: Schema.optionalKey(Version.annotate({ description: "Default: the newest." })),
    styleCoords: Schema.optionalKey(StyleCoords),
    markIds: Schema.optionalKey(
      Schema.Array(Schema.String).annotate({ description: "Ids of the user's marks it answers." }),
    ),
    dryRun: Schema.optionalKey(
      Schema.Boolean.annotate({
        description: "Only check the draft and return its script.",
      }),
    ),
  }),
  success: Schema.Struct({
    version: Schema.NullOr(Version),
    durationMs: Schema.Int,
    script: Schema.String.annotate({
      description: "One line per segment as `role id start-end | words`, in output milliseconds.",
    }),
    warnings: Schema.Array(Schema.String).annotate({
      description:
        "Where a segment opens or stops inside a sentence, with the words the viewer does not hear, or slices through speech without a pause.",
    }),
  }),
})
  .annotate(Tool.Title, "Save video version")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients);

const RenderQcTool = Tool.make("video_render_qc", {
  ...shared,
  description:
    "Sample up to 24 frames across the version, including captions, graphics, cutaways and scene steps. Inspect every image. After a fix, check the new version again before presenting or exporting it.",
  parameters: Schema.Struct({ version: Version }),
  success: Schema.Struct({ frames: Schema.Array(Schema.String) }),
})
  .annotate(Tool.Title, "Check video frames")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients);

const ExportTool = Tool.make("video_export_mp4", {
  ...shared,
  description:
    "Render a version to an MP4 in exports/, only when the user asks for the file. Long videos answer `running`; call again until `done`.",
  parameters: Schema.Struct({ version: Version }),
  success: Schema.Union([
    Schema.Struct({ status: Schema.Literal("running") }),
    Schema.Struct({ status: Schema.Literal("done"), path: Schema.String }),
  ]),
})
  .annotate(Tool.Title, "Export video")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients);

export const VideoToolkit = Toolkit.make(
  GuideTool,
  ListMediaTool,
  IngestTool,
  TranscriptTool,
  ExtractFramesTool,
  ListVersionsTool,
  ReadVersionTool,
  ListStylesTool,
  ListSfxTool,
  ReadStyleTool,
  StudyReferenceTool,
  SaveStyleTool,
  WriteVersionTool,
  RenderQcTool,
  ExportTool,
);
