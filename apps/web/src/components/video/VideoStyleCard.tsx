import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import {
  roughChoices,
  videoRestyleRequest,
  videoStyleRequest,
} from "@t3tools/client-runtime/video-stage";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { styleLabel, type StyleCoords, type StyleLabel } from "@t3tools/contracts/video";
import { T, useGT, useMessages, msg, Var } from "gt-react";
import { SwatchBookIcon } from "lucide-react";
import { useEffect, useState, type KeyboardEvent, type PointerEvent } from "react";

import { useRightPanelStore } from "../../rightPanelStore";
import { useEnvironmentQuery } from "../../state/query";
import { videoEnvironment } from "../../state/video";
import { useVideoStyles } from "../../videoStylesStore";
import { useShownVideoVersion } from "../../videoVersionStore";
import { Button } from "../ui/button";
import { preloadVideoStagePanel } from "../chat/rightPanelSurfacePreload";
import { type ThreadVideo, useThreadVideo } from "./useThreadVideo";
import { VideoOpeningsCard } from "./VideoOpeningsCard";
import { useStyleUrl } from "./VideoStylesDialog";

const COLUMNS = 23;
const ROWS = 9;
const KEY_STEP = 0.1;
const CENTER: StyleCoords = { pace: 0.5, effects: 0.5 };
const LABELS: Readonly<Record<StyleLabel, string>> = {
  Cinematic: msg("Cinematic"),
  Hype: msg("Hype"),
  Podcast: msg("Podcast"),
  "Jump-cut vlog": msg("Jump-cut vlog"),
  Polished: msg("Polished"),
  Balanced: msg("Balanced"),
};

const shownVersions = new Map<string, string>();
const openedWhileCreating = new Set<string>();

const clamp = (value: number) => Math.min(1, Math.max(0, value));

export function VideoStyleCard(props: {
  readonly threadRef: ScopedThreadRef;
  readonly idle: boolean;
  readonly canSend: boolean;
  readonly onSend: (text: string) => Promise<void>;
}) {
  const { threadRef } = props;
  const styles = useVideoStyles(threadRef);
  const video = useThreadVideo(threadRef);
  const { data } = useEnvironmentQuery(video && videoEnvironment.project(video.target));
  const latest = data?.versions.at(-1);
  const version = latest?.version;
  const versionStamp = latest === undefined ? undefined : `${latest.version}:${latest.createdAt}`;
  const [shown, select] = useShownVideoVersion(
    threadRef,
    version ?? 0,
    data?.versions.map((entry) => entry.version),
  );
  const hasVideoProject = latest !== undefined || (data?.media.length ?? 0) > 0;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- opens the right panel when the server has a version this window has not shown
  useEffect(() => {
    const threadKey = scopedThreadKey(threadRef);
    if (versionStamp === undefined || shownVersions.get(threadKey) === versionStamp) return;
    shownVersions.set(threadKey, versionStamp);
    useRightPanelStore.getState().open(threadRef, "video");
  }, [versionStamp, threadRef]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- opens the right panel automatically when video generation starts
  useEffect(() => {
    const threadKey = scopedThreadKey(threadRef);
    if (hasVideoProject) preloadVideoStagePanel();
    if (props.idle) {
      openedWhileCreating.delete(threadKey);
      return;
    }
    if (!hasVideoProject || openedWhileCreating.has(threadKey)) return;
    openedWhileCreating.add(threadKey);
    useRightPanelStore.getState().open(threadRef, "video");
  }, [props.idle, hasVideoProject, threadRef]);
  if (!props.idle || !latest || !video) return null;
  return (
    <div className="chat-content-lane">
      {latest.stage === "rough" ? (
        <VideoOpeningsCard
          choices={roughChoices(data?.versions ?? [])}
          shown={shown}
          canSend={props.canSend}
          chosenStyle={styles.chosen}
          style={
            <ChosenStyle video={video} style={styles.chosen} onOpen={() => styles.setOpen(true)} />
          }
          onSelect={(picked) => {
            select(picked);
            useRightPanelStore.getState().open(threadRef, "video");
          }}
          onSend={(text) => props.onSend(text).then(styles.markTold)}
        />
      ) : (
        <StylePad
          key={`${latest.version}:${latest.createdAt}`}
          version={latest.version}
          start={latest.styleCoords ?? CENTER}
          canSend={props.canSend}
          style={styles.chosen === latest.style ? null : styles.chosen}
          onStyleSent={styles.markTold}
          onSend={props.onSend}
          onOpenStyles={() => styles.setOpen(true)}
        />
      )}
    </div>
  );
}

function ChosenStyle(props: {
  readonly video: ThreadVideo;
  readonly style: string | null;
  readonly onOpen: () => void;
}) {
  const { environmentId } = props.video.target;
  const { data } = useEnvironmentQuery(
    props.style === null ? null : videoEnvironment.styles({ environmentId, input: {} }),
  );
  const url = useStyleUrl(environmentId);
  const style = data?.styles.find(({ id }) => id === props.style);
  const poster = url(style?.posterUrl ?? null);
  return (
    <Button size="sm" variant="outline" onClick={props.onOpen}>
      {poster ? (
        <img src={poster} alt="" className="size-4 rounded-sm object-cover" />
      ) : (
        <SwatchBookIcon />
      )}
      {style ? <span dir="auto">{style.name}</span> : <T>Choose a style</T>}
    </Button>
  );
}

function StylePad(props: {
  readonly version: number;
  readonly start: StyleCoords;
  readonly canSend: boolean;
  readonly style: string | null;
  readonly onStyleSent: () => void;
  readonly onOpenStyles: () => void;
  readonly onSend: (text: string) => Promise<void>;
}) {
  const { version, start } = props;
  const gt = useGT();
  const m = useMessages();
  const [coords, setCoords] = useState(start);
  const [sending, setSending] = useState(false);
  const moved = coords.pace !== start.pace || coords.effects !== start.effects;
  const next = version + 1;

  const place = (event: PointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    setCoords({
      pace: clamp((event.clientX - bounds.left) / bounds.width),
      effects: clamp(1 - (event.clientY - bounds.top) / bounds.height),
    });
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[
      event.key
    ];
    if (!step) return;
    event.preventDefault();
    const [pace = 0, effects = 0] = step;
    setCoords({
      pace: clamp(coords.pace + pace * KEY_STEP),
      effects: clamp(coords.effects + effects * KEY_STEP),
    });
  };
  const send = async () => {
    setSending(true);
    const requests = [
      ...(props.style === null ? [] : [videoRestyleRequest(version, props.style)]),
      ...(moved ? [videoStyleRequest({ version, coords })] : []),
    ];
    await props
      .onSend(requests.join("\n"))
      .then(props.onStyleSent)
      .catch(() => undefined);
    setSending(false);
  };

  return (
    <section
      aria-label={gt`Edit style`}
      className="my-3 flex max-w-lg flex-col gap-3 rounded-xl border bg-card p-4"
    >
      <header className="flex items-center gap-2 text-sm">
        <h3 className="font-medium">
          <T>Edit style</T>
        </h3>
        <span className="flex items-center gap-1.5 rounded-full bg-muted px-2 py-0.5 text-xs">
          <span className="size-1.5 rounded-full bg-success" />
          {m(LABELS[styleLabel(coords)])}
        </span>
        <span className="ms-auto text-muted-foreground text-xs">
          <T>Drag the dot</T>
        </span>
      </header>
      <div
        role="application"
        tabIndex={0}
        aria-label={gt`Style pad. Left is calmer, right is faster, up is more effects. Use the arrow keys.`}
        className="relative h-44 cursor-pointer touch-none overflow-hidden rounded-lg border bg-background outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        onKeyDown={onKeyDown}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          place(event);
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) place(event);
        }}
      >
        <DotGrid coords={coords} />
        <CornerLabel place="top-2 left-3" text={m(LABELS.Cinematic)} />
        <CornerLabel place="top-2 right-3" text={m(LABELS.Hype)} />
        <CornerLabel place="bottom-2 left-3" text={m(LABELS.Podcast)} />
        <CornerLabel place="right-3 bottom-2" text={m(LABELS["Jump-cut vlog"])} />
        <CornerLabel place="top-2 left-1/2 -translate-x-1/2" text={gt`more effects ↑`} />
        <CornerLabel place="bottom-2 left-1/2 -translate-x-1/2" text={gt`← calmer · faster →`} />
        <span
          className="pointer-events-none absolute size-5 -translate-1/2 rounded-full border-3 border-success bg-white shadow-md"
          style={{ left: `${coords.pace * 100}%`, top: `${(1 - coords.effects) * 100}%` }}
        />
      </div>
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="outline" onClick={props.onOpenStyles}>
          <SwatchBookIcon />
          <T>Change style</T>
        </Button>
        <Button
          size="sm"
          disabled={(!moved && props.style === null) || sending || !props.canSend}
          onClick={() => void send()}
        >
          <T>
            Make v<Var>{next}</Var>
          </T>
        </Button>
      </div>
    </section>
  );
}

function CornerLabel(props: { readonly place: string; readonly text: string }) {
  return (
    <span
      dir="auto"
      className={`pointer-events-none absolute whitespace-nowrap rounded bg-background/80 px-1 text-muted-foreground text-xs ${props.place}`}
    >
      {props.text}
    </span>
  );
}

const DOTS = Array.from({ length: COLUMNS * ROWS }, (_, index) => ({
  x: (index % COLUMNS) / (COLUMNS - 1),
  y: Math.floor(index / COLUMNS) / (ROWS - 1),
}));

function DotGrid(props: { readonly coords: StyleCoords }) {
  const { pace, effects } = props.coords;
  return (
    <svg aria-hidden className="absolute inset-0 size-full text-foreground">
      {DOTS.map(({ x, y }) => {
        const across = Math.abs(x - pace);
        const along = Math.abs(1 - y - effects);
        const near = Math.max(0, 1 - Math.hypot(across * 2.4, along * 1.4) * 1.6);
        return (
          <circle
            key={`${x}-${y}`}
            cx={`${4 + x * 92}%`}
            cy={`${14 + y * 72}%`}
            r={1 + near * 2}
            fill="currentColor"
            opacity={0.12 + near * 0.55}
          />
        );
      })}
    </svg>
  );
}
