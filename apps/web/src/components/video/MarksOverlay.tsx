import type { AttachedVideoMark } from "@t3tools/client-runtime/video-marks";
import { PlusIcon } from "lucide-react";
import { T, useGT } from "gt-react";
import { useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";

import { cn } from "~/lib/utils";
import { Button } from "../ui/button";
import { Textarea } from "../ui/textarea";
import { useVideoFrame, type VideoPlayer } from "./videoPlayer";

const DRAG_THRESHOLD = 0.02;
const SHOWN_AROUND_MS = 700;
const FLIP_X_THRESHOLD = 0.68;

export type VideoTool = "auto" | "point" | "box" | "range";
export type MarkShape = AttachedVideoMark["shape"];
export type DraftMark = { readonly timeMs: number; readonly shape: MarkShape };

type Corner = { readonly x: number; readonly y: number };

const clamp = (value: number) => Math.min(1, Math.max(0, value));

function cornerAt(event: PointerEvent<HTMLElement>): Corner {
  const bounds = event.currentTarget.getBoundingClientRect();
  return {
    x: clamp((event.clientX - bounds.left) / bounds.width),
    y: clamp((event.clientY - bounds.top) / bounds.height),
  };
}

function shapeBetween(tool: VideoTool, from: Corner, to: Corner): MarkShape | null {
  const w = Math.abs(to.x - from.x);
  const h = Math.abs(to.y - from.y);
  const dragged = Math.max(w, h) > DRAG_THRESHOLD;
  if (tool === "point" || (tool === "auto" && !dragged)) return { kind: "point", ...to };
  if (!dragged) return null;
  return { kind: "box", x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), w, h };
}

export function MarksOverlay(props: {
  readonly player: VideoPlayer;
  readonly fps: number;
  readonly tool: VideoTool;
  readonly canMark: boolean;
  readonly marks: ReadonlyArray<AttachedVideoMark & { readonly number: number }>;
  readonly draft: DraftMark | null;
  readonly onDraft: (draft: DraftMark | null) => void;
}) {
  const { player, fps, tool, canMark, onDraft } = props;
  const gt = useGT();
  const [drag, setDrag] = useState<{ from: Corner; to: Corner } | null>(null);
  const drawing = drag && shapeBetween(tool, drag.from, drag.to);
  const enabled = canMark && tool !== "range";

  const finish = (event: PointerEvent<HTMLDivElement>) => {
    if (drag === null) return;
    const shape = shapeBetween(tool, drag.from, cornerAt(event));
    setDrag(null);
    if (shape) onDraft({ timeMs: Math.round((player.frames.get() * 1_000) / fps), shape });
  };

  return (
    <div
      role="application"
      aria-label={gt`Video frame. Click to mark a point, drag to mark an area.`}
      className={cn("absolute inset-0 touch-none", enabled ? "cursor-crosshair" : "cursor-default")}
      onPointerDown={(event) => {
        if (!enabled || event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        player.pause();
        onDraft(null);
        const from = cornerAt(event);
        setDrag({ from, to: from });
      }}
      onPointerMove={(event) => {
        if (drag) setDrag({ from: drag.from, to: cornerAt(event) });
      }}
      onPointerUp={finish}
      onPointerCancel={() => setDrag(null)}
    >
      {props.marks.map((mark) => (
        <PlacedMark key={mark.id} mark={mark} number={mark.number} player={player} fps={fps} />
      ))}
      {drawing ? <MarkShapeView shape={drawing} draft /> : null}
      {props.draft && !drawing ? <MarkShapeView shape={props.draft.shape} draft /> : null}
    </div>
  );
}

function PlacedMark(props: {
  readonly mark: AttachedVideoMark;
  readonly number: number;
  readonly player: VideoPlayer;
  readonly fps: number;
}) {
  const { timeMs, shape } = props.mark;
  const endMs = shape.kind === "range" ? shape.endTimeMs : timeMs + SHOWN_AROUND_MS;
  const near = useVideoFrame(props.player.frames, (frame) => {
    const nowMs = (frame * 1_000) / props.fps;
    return nowMs >= timeMs - SHOWN_AROUND_MS && nowMs <= endMs;
  });
  return near ? <MarkShapeView shape={shape} label={String(props.number)} /> : null;
}

const percent = (value: number) => `${value * 100}%`;

function MarkShapeView(props: {
  readonly shape: MarkShape;
  readonly label?: string;
  readonly draft?: boolean;
}) {
  const { shape, label, draft } = props;
  if (shape.kind === "range") return null;
  if (shape.kind === "point") {
    return (
      <span
        className="pointer-events-none absolute flex size-6 -translate-1/2 items-center justify-center rounded-full border-2 border-white bg-info font-medium text-2xs text-white shadow-md"
        style={{ left: percent(shape.x), top: percent(shape.y) }}
      >
        {label ?? (draft ? <PlusIcon className="size-3.5" /> : null)}
      </span>
    );
  }
  return (
    <span
      className="pointer-events-none absolute rounded-md border-2 border-info bg-info/15 ring-1 ring-white/60"
      style={{
        left: percent(shape.x),
        top: percent(shape.y),
        width: percent(shape.w),
        height: percent(shape.h),
      }}
    >
      {label ? (
        <span className="absolute -top-3 -left-3 flex size-6 items-center justify-center rounded-full border-2 border-white bg-info font-medium text-2xs text-white">
          {label}
        </span>
      ) : null}
    </span>
  );
}

export function markPopoverStyle(shape: Exclude<MarkShape, { kind: "range" }>): CSSProperties {
  const anchorX = shape.kind === "point" ? shape.x : shape.x + shape.w;
  const anchorY = shape.kind === "point" ? shape.y : shape.y;
  const shiftY = anchorY < 0.22 ? "-15%" : anchorY > 0.85 ? "-95%" : "-72%";
  if (anchorX <= FLIP_X_THRESHOLD) {
    return {
      left: `calc(${percent(anchorX)} + 14px)`,
      top: percent(anchorY),
      transform: `translateY(${shiftY})`,
    };
  }
  const leftEdge = shape.kind === "point" ? shape.x : shape.x;
  if (leftEdge >= 1 - FLIP_X_THRESHOLD) {
    return {
      right: `calc(${percent(1 - leftEdge)} + 14px)`,
      top: percent(anchorY),
      transform: `translateY(${shiftY})`,
    };
  }
  return {
    left: "50%",
    top: percent(anchorY),
    transform: `translate(-50%, ${shiftY})`,
  };
}

export function MarkNoteForm(props: {
  readonly saving: boolean;
  readonly onSave: (note: string) => void;
  readonly onCancel: () => void;
}) {
  const gt = useGT();
  const [note, setNote] = useState("");
  const save = () => {
    if (note.trim() !== "" && !props.saving) props.onSave(note.trim());
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    event.stopPropagation();
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      save();
    }
    if (event.key === "Escape") {
      event.preventDefault();
      props.onCancel();
    }
  };
  return (
    <div
      className="flex w-60 flex-col gap-2 rounded-xl border border-border/80 bg-popover/95 p-2 shadow-xl backdrop-blur-md"
      onPointerDown={(event) => event.stopPropagation()}
    >
      <Textarea
        autoFocus
        size="sm"
        rows={2}
        value={note}
        disabled={props.saving}
        placeholder={gt`What should change here?`}
        aria-label={gt`Note for this mark`}
        onChange={(event) => setNote(event.target.value)}
        onKeyDown={onKeyDown}
      />
      <div className="flex items-center justify-end gap-1">
        <Button
          size="compact"
          variant="ghost-muted"
          disabled={props.saving}
          onClick={props.onCancel}
        >
          <T>Cancel</T>
        </Button>
        <Button size="compact" disabled={props.saving || note.trim() === ""} onClick={save}>
          {props.saving ? <T>Adding…</T> : <T>Add</T>}
        </Button>
      </div>
    </div>
  );
}
