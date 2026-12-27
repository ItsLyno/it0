import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { roughChoices, videoStyleRequest } from "@t3tools/client-runtime/video-stage";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { styleLabel, type StyleCoords, type StyleLabel } from "@t3tools/contracts/video";
import { T, useGT, useMessages, msg, Var } from "gt-react";
import { useEffect, useState, type KeyboardEvent, type PointerEvent } from "react";

import { useRightPanelStore } from "../../rightPanelStore";
import { useEnvironmentQuery } from "../../state/query";
import { videoEnvironment } from "../../state/video";
import { useShownVideoVersion } from "../../videoVersionStore";
import { Button } from "../ui/button";
import { HalftoneGlassSquircle } from "../ui/image-generation-loader";
import { useThreadVideo } from "./useThreadVideo";
import { VideoOpeningsCard } from "./VideoOpeningsCard";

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

const shownVersions = new Map<string, number>();

const clamp = (value: number) => Math.min(1, Math.max(0, value));

/** Follows the thread's newest version: opens it in the panel and, once idle, offers the next step. */
export function VideoStyleCard(props: {
  readonly threadRef: ScopedThreadRef;
  readonly idle: boolean;
  readonly canSend: boolean;
  readonly onSend: (text: string) => Promise<void>;
}) {
  const { threadRef } = props;
  const gt = useGT();
  const video = useThreadVideo(threadRef);
  const { data } = useEnvironmentQuery(video && videoEnvironment.project(video.target));
  const latest = data?.versions.at(-1);
  const version = latest?.version;
  const [shown, select] = useShownVideoVersion(threadRef, version ?? 0);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- opens the right panel when the server has a version this window has not shown
  useEffect(() => {
    const threadKey = scopedThreadKey(threadRef);
    if (version === undefined || shownVersions.get(threadKey) === version) return;
    shownVersions.set(threadKey, version);
    useRightPanelStore.getState().open(threadRef, "video");
  }, [version, threadRef]);
  const hasVideoProject = latest !== undefined || (data?.media.length ?? 0) > 0;
  if (!props.idle) {
    if (!hasVideoProject) return null;
    return (
      <div className="chat-content-lane">
        <section
          role="status"
          aria-label={latest ? gt`Creating next version` : gt`Creating video`}
          className="my-3 flex max-w-lg items-center gap-4 rounded-xl border bg-card p-4"
        >
          <HalftoneGlassSquircle size="portrait" variant="stage" interactive />
          <div className="flex min-w-0 flex-col gap-0.5">
            <h3 className="font-medium text-sm">
              {latest ? <T>Creating next version…</T> : <T>Creating video…</T>}
            </h3>
            <p className="text-muted-foreground text-xs">
              {latest ? (
                <T>The updated cut will open in the Video panel once ready.</T>
              ) : (
                <T>Your first cut will open in the Video panel once ready.</T>
              )}
            </p>
          </div>
        </section>
      </div>
    );
  }
  if (!latest) return null;
  return (
    <div className="chat-content-lane">
      {latest.stage === "rough" ? (
        <VideoOpeningsCard
          choices={roughChoices(data?.versions ?? [])}
          shown={shown}
          canSend={props.canSend}
          onSelect={(picked) => {
            select(picked);
            useRightPanelStore.getState().open(threadRef, "video");
          }}
          onSend={props.onSend}
        />
      ) : (
        <StylePad
          key={latest.version}
          version={latest.version}
          start={latest.styleCoords ?? CENTER}
          canSend={props.canSend}
          onSend={props.onSend}
        />
      )}
    </div>
  );
}

function StylePad(props: {
  readonly version: number;
  readonly start: StyleCoords;
  readonly canSend: boolean;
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
    await props.onSend(videoStyleRequest({ version, coords })).catch(() => undefined);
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
      <div className="flex justify-end">
        <Button
          size="sm"
          disabled={!moved || sending || !props.canSend}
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
