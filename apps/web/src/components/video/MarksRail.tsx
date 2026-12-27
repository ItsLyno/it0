import type { AttachedVideoMark } from "@t3tools/client-runtime/video-marks";
import { formatVideoTime } from "@t3tools/client-runtime/video-stage";
import { XIcon } from "lucide-react";
import { T, useGT, Var } from "gt-react";

import { isMacPlatform } from "~/lib/utils";
import { Button } from "../ui/button";

export type RailMark = AttachedVideoMark & {
  readonly note: string;
  readonly snapshotUrl: string | null;
};

function zoomOnMark(shape: AttachedVideoMark["shape"]) {
  if (shape.kind === "range") return undefined;
  const { x, y, w, h } = shape.kind === "box" ? shape : { ...shape, w: 0, h: 0 };
  const scale = Math.min(3, Math.max(1, 0.8 / Math.max(w, h, 0.01)));
  return {
    transform: `scale(${scale})`,
    transformOrigin: `${(x + w / 2) * 100}% ${(y + h / 2) * 100}%`,
  };
}

export function MarksRail(props: {
  readonly marks: ReadonlyArray<RailMark>;
  readonly onSelect: (mark: RailMark) => void;
  readonly onRemove: (mark: RailMark) => void;
  readonly onClear: () => void;
}) {
  const gt = useGT();
  const kindLabel = (mark: RailMark) =>
    mark.shape.kind === "point" ? gt`Point` : mark.shape.kind === "box" ? gt`Area` : gt`Time`;
  return (
    <section className="flex w-full flex-col gap-2" aria-label={gt`Marks`}>
      <header className="flex h-7 items-center gap-2 text-sm">
        <h3 className="font-medium">
          <T>Marks</T>
        </h3>
        <span className="text-muted-foreground tabular-nums">{props.marks.length}</span>
        {props.marks.length > 0 ? (
          <div className="ms-auto">
            <Button size="compact" variant="ghost-muted" onClick={props.onClear}>
              <T>Clear</T>
            </Button>
          </div>
        ) : null}
      </header>
      {props.marks.length === 0 ? (
        <div className="rounded-lg border border-dashed p-3 text-muted-foreground text-xs leading-relaxed">
          <p className="mb-1 font-medium text-foreground">
            <T>Point at what to change</T>
          </p>
          <T>
            Click a thing or drag a box on the video, or hold{" "}
            <Var>{isMacPlatform(navigator.platform) ? "⌘" : "Ctrl"}</Var> and drag across the
            filmstrip. Marks go with your next message.
          </T>
        </div>
      ) : (
        <ol className="flex flex-col gap-1">
          {props.marks.map((mark, index) => (
            <li key={mark.id} className="group relative flex rounded-md hover:bg-accent/60">
              <button
                type="button"
                className="flex min-w-0 flex-1 items-center gap-2.5 p-1.5 pe-8 text-start outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                onClick={() => props.onSelect(mark)}
              >
                <span className="relative h-12 w-7 shrink-0 overflow-hidden rounded bg-muted">
                  {mark.snapshotUrl ? (
                    <img
                      src={mark.snapshotUrl}
                      alt=""
                      className="size-full object-cover"
                      style={zoomOnMark(mark.shape)}
                    />
                  ) : null}
                </span>
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="flex items-center gap-1.5 text-muted-foreground text-xs">
                    <span className="flex size-4 items-center justify-center rounded-full bg-info font-medium text-3xs text-white">
                      {index + 1}
                    </span>
                    {kindLabel(mark)} · v{mark.version} · {formatVideoTime(mark.timeMs)}
                  </span>
                  <span className="truncate text-sm" dir="auto">
                    {mark.note}
                  </span>
                </span>
              </button>
              <div className="absolute end-1 top-1.5 opacity-0 focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100">
                <Button
                  size="icon-xs"
                  variant="ghost-muted"
                  aria-label={gt`Remove mark`}
                  onClick={() => props.onRemove(mark)}
                >
                  <XIcon />
                </Button>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
