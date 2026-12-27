import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import {
  CompositionTimeline,
  StyleCoords,
  VideoMark,
  VideoMediaFile,
  VideoMediaKey,
  VideoPause,
  VideoProbe,
  VideoStage,
  VideoStory,
  VideoTimelineSpec,
  VideoVersionMeta,
} from "@t3tools/contracts/video";
import * as Schema from "effect/Schema";
import * as McpSchema from "effect/ai/McpSchema";
import * as Tool from "effect/ai/Tool";
import * as Toolkit from "effect/ai/Toolkit";

import * as ProjectStore from "../../../orchestration-v2/ProjectStore.ts";
import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";
import * as VideoStudio from "../../../video/VideoStudio.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";

const shared = {
  failure: OrchestratorMcpFailure,
  failureMode: "return" as const,
  dependencies: [
    McpInvocationContext.McpInvocationContext,
    ThreadManagementService.ThreadManagementService,
    ProjectStore.ProjectStoreV2,
    VideoStudio.VideoStudio,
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
    "Get the words of an ingested file, one phrase per line as `start-end | index:word index:word`, and its pauses over 350 ms, in source milliseconds. Segments, titles and cutaways refer to words by these indices.",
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

const WriteVersionTool = Tool.make("video_write_version", {
  ...shared,
  description:
    "Save the video as a new version and show it to the user: first a `rough` cut (the story and the hook, in a plain look), then a `final` built on the rough cut the user chose. Fields left out come from the base version. Earlier versions never change. Mistakes in the story, timeline or code are returned and nothing is saved; while people are being cut out, send the same version again. Read the returned script as someone who has not seen the footage.",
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
          "The whole timeline. Slots and cutaways left out of it are gone from the new version.",
      }),
    ),
    look: Schema.optionalKey(Code.annotate({ description: "Look TSX, the whole file." })),
    design: Schema.optionalKey(
      Code.annotate({ description: "Design system TSX, the whole file." }),
    ),
    designPreset: Schema.optionalKey(Schema.Literals(VideoStudio.VIDEO_DESIGNS)),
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
    "Draw the first frame of a version, its middle, its end, every title and cutaway and every step of a scene, and return the picture paths. Open every one and check it before you answer the user.",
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
  WriteVersionTool,
  RenderQcTool,
  ExportTool,
);
