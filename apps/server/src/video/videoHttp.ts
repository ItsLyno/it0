import * as NodeHttpServerRequest from "@effect/platform-node/NodeHttpServerRequest";
import { ThreadId } from "@t3tools/contracts/baseSchemas";
import {
  VideoError,
  VideoMediaFolder,
  type VideoImportInput,
  type VideoMark,
  type VideoPreviewMedia,
  type VideoStyleLearningJob,
  type VideoStyleList,
} from "@t3tools/contracts/video";
import { sfxClipKey } from "@t3tools/video-runtime/media";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { issueAssetUrl } from "../assets/AssetAccess.ts";
import * as AssetSigner from "../assets/AssetSigner.ts";
import { base64UrlDecodeUtf8, base64UrlEncode } from "../auth/utils.ts";
import { allowLongUpload } from "../httpResponseErrorGuard.ts";
import { requestUrl } from "../requestUrl.ts";
import * as VideoRenderer from "./VideoRenderer.ts";
import { unusedFile } from "./unusedFile.ts";
import type * as VideoMedia from "./VideoMedia.ts";
import * as VideoStudio from "./VideoStudio.ts";
import type * as VideoStyles from "./VideoStyles.ts";

const PREVIEW_PAGE_PATH = "/api/video/preview.html";
const PREVIEW_SCRIPT_PATH = "/api/video/preview.js";
const IMPORT_ROUTE_PREFIX = "/api/video/import";
const IMPORT_URL_TTL_MS = 6 * 60 * 60 * 1_000;
const PREVIEW_POLICY = [
  "default-src 'none'",
  "script-src 'self' 'unsafe-eval'",
  "style-src 'unsafe-inline'",
  "font-src data:",
  "img-src 'self' data: blob:",
  "media-src 'self' data: blob:",
  "sandbox allow-scripts",
].join("; ");
const PREVIEW_PAGE = `<!doctype html>
<meta charset="utf-8">
<style>html,body,#root{height:100%;margin:0;background:#000;overflow:hidden}</style>
<div id="root"></div>
<script src="${PREVIEW_SCRIPT_PATH}"></script>
`;

const ImportClaims = Schema.fromJsonString(
  Schema.Struct({
    kind: Schema.Literal("video-import"),
    cwd: Schema.String,
    folder: VideoMediaFolder,
    name: Schema.String,
    sizeBytes: Schema.Number,
    expiresAt: Schema.Number,
  }),
);
const encodeClaims = Schema.encodeEffect(ImportClaims);
const decodeClaims = Schema.decodeUnknownOption(ImportClaims);

const fileUrl = (path: string) =>
  issueAssetUrl({
    resource: { _tag: "media-file", threadId: ThreadId.make("video"), path },
  }).pipe(
    Effect.map(({ relativeUrl }) => relativeUrl),
    Effect.mapError(
      (cause) =>
        new VideoError({ code: "failed", message: "A video file could not be opened.", cause }),
    ),
  );

export const videoPreviewMedia = Effect.fn("video.previewMedia")(function* (
  source: VideoMedia.IngestedMedia,
) {
  return {
    kind: source.probe.kind,
    relativeUrl: yield* fileUrl(source.previewFile),
    filmstrip: source.filmstrip && {
      ...source.filmstrip,
      relativeUrl: yield* fileUrl(source.filmstripFile),
    },
  } satisfies VideoPreviewMedia;
});

export const videoStyleList = Effect.fn("video.styleList")(function* (
  styles: ReadonlyArray<VideoStyles.ListedStyle>,
  learning: ReadonlyArray<VideoStyleLearningJob> = [],
) {
  const url = (file: string | null) => (file === null ? Effect.succeed(null) : fileUrl(file));
  return {
    styles: yield* Effect.forEach(styles, ({ posterFile, clipFile, ...style }) =>
      Effect.all({ posterUrl: url(posterFile), clipUrl: url(clipFile) }).pipe(
        Effect.map((urls) => ({ ...style, ...urls })),
      ),
    ),
    learning,
  } satisfies VideoStyleList;
});

export const videoVersionView = Effect.fn("video.versionView")(function* (
  root: string,
  { sources, ...version }: VideoStudio.StoredVersion,
) {
  const studio = yield* VideoStudio.VideoStudio;
  const clips = yield* studio.people(root, { timeline: version.timeline, sources });
  const people = yield* Effect.forEach(clips, ([segmentId, { path, startsAtMs }]) =>
    fileUrl(path).pipe(
      Effect.map((relativeUrl) => [segmentId, { relativeUrl, startsAtMs }] as const),
    ),
  );
  const media = yield* Effect.forEach(sources.values(), (source) =>
    videoPreviewMedia(source).pipe(Effect.map((shown) => [source.mediaKey, shown] as const)),
  );
  const sfxSounds = [...new Set(version.timeline.sfx?.map((cue) => cue.sound) ?? [])];
  const sfxMedia = yield* Effect.forEach(sfxSounds, (sound) =>
    studio.sfxFile(sound).pipe(
      Effect.flatMap(fileUrl),
      Effect.map(
        (relativeUrl) =>
          [
            sfxClipKey(sound),
            {
              kind: "audio" as const,
              relativeUrl,
              filmstrip: null,
            } satisfies VideoPreviewMedia,
          ] as const,
      ),
    ),
  );
  return {
    ...version,
    media: Object.fromEntries([...media, ...sfxMedia]),
    people: Object.fromEntries(people),
  };
});

export const videoMarkResult = Effect.fn("video.markResult")(function* (
  cwd: string,
  { mark, snapshot }: { readonly mark: VideoMark; readonly snapshot: string },
) {
  const path = yield* Path.Path;
  return {
    mark,
    snapshotPath: path.relative(cwd, snapshot),
    snapshotUrl: yield* fileUrl(snapshot),
  };
});

export const issueVideoImportUrl = Effect.fn("video.issueImportUrl")(function* (
  input: VideoImportInput,
) {
  const signer = yield* AssetSigner.AssetSigner;
  const expiresAt = (yield* Clock.currentTimeMillis) + IMPORT_URL_TTL_MS;
  const claims = yield* encodeClaims({
    kind: "video-import",
    cwd: input.cwd,
    folder: input.folder,
    name: input.name,
    sizeBytes: input.sizeBytes,
    expiresAt,
  }).pipe(Effect.orDie);
  const payload = base64UrlEncode(claims);
  const signature = yield* signer
    .sign(payload)
    .pipe(
      Effect.mapError(
        (cause) =>
          new VideoError({ code: "failed", message: "The upload could not be prepared.", cause }),
      ),
    );
  return { uploadUrl: `${IMPORT_ROUTE_PREFIX}/${payload}.${signature}` };
});

const readImportClaims = Effect.fn("video.readImportClaims")(function* (token: string) {
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra !== undefined) return undefined;
  const signer = yield* AssetSigner.AssetSigner;
  const verified = yield* signer.verify(payload, signature).pipe(Effect.orElseSucceed(() => false));
  if (!verified) return undefined;
  const claims = Option.getOrUndefined(decodeClaims(base64UrlDecodeUtf8(payload)));
  return claims && claims.expiresAt > (yield* Clock.currentTimeMillis) ? claims : undefined;
});

const layerImportRoute = HttpRouter.add(
  "POST",
  `${IMPORT_ROUTE_PREFIX}/*`,
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const pathname = Option.match(requestUrl(request), {
      onNone: () => "",
      onSome: (url) => url.pathname,
    });
    const claims = yield* readImportClaims(pathname.slice(IMPORT_ROUTE_PREFIX.length + 1));
    if (!claims) return HttpServerResponse.text("Not Found", { status: 404 });
    if (Number(request.headers["content-length"]) !== claims.sizeBytes) {
      return HttpServerResponse.text("Content-Length must match the upload size.", { status: 400 });
    }
    allowLongUpload(NodeHttpServerRequest.toIncomingMessage(request));
    const directory = path.join(claims.cwd, "media", claims.folder);
    const partial = yield* fileSystem.makeTempFileScoped({ directory, prefix: ".upload-" });
    yield* request.stream.pipe(Stream.run(fileSystem.sink(partial)));
    const received = Number((yield* fileSystem.stat(partial)).size);
    if (received !== claims.sizeBytes) {
      return HttpServerResponse.text("The upload was cut short.", { status: 400 });
    }
    yield* fileSystem.rename(partial, yield* unusedFile(directory, claims.name));
    yield* (yield* VideoStudio.VideoStudio).mediaAdded(claims.cwd);
    return HttpServerResponse.empty({ status: 204 });
  }).pipe(
    Effect.scoped,
    Effect.tapError((cause) => Effect.logWarning("A video import failed.", { cause })),
    Effect.orElseSucceed(() => HttpServerResponse.text("The upload failed.", { status: 500 })),
  ),
  { redactedParams: ["*"] },
);

const layerPreviewPageRoute = HttpRouter.add(
  "GET",
  PREVIEW_PAGE_PATH,
  Effect.succeed(
    HttpServerResponse.text(PREVIEW_PAGE, {
      contentType: "text/html; charset=utf-8",
      headers: { "content-security-policy": PREVIEW_POLICY, "cache-control": "no-cache" },
    }),
  ),
);

const layerPreviewScriptRoute = HttpRouter.add(
  "GET",
  PREVIEW_SCRIPT_PATH,
  Effect.gen(function* () {
    const renderer = yield* VideoRenderer.VideoRenderer;
    const path = yield* Path.Path;
    const directory = yield* renderer.runtime;
    return yield* HttpServerResponse.file(path.join(directory, "dist", "preview.js"), {
      contentType: "text/javascript; charset=utf-8",
      headers: { "cache-control": "no-cache" },
    });
  }).pipe(
    Effect.tapError((cause) => Effect.logWarning("The video preview is unavailable.", { cause })),
    Effect.orElseSucceed(() =>
      HttpServerResponse.text("The video preview is unavailable.", { status: 503 }),
    ),
  ),
);

export const layerVideoRoutes = Layer.mergeAll(
  layerPreviewPageRoute,
  layerPreviewScriptRoute,
  layerImportRoute,
);
