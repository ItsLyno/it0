import { useAtomValue } from "@effect/atom-react";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { resolveAssetUrl } from "@t3tools/client-runtime/state/assets";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { VideoStyleCategory, VideoStyleView } from "@t3tools/contracts/video";
import { FileVideoIcon, Trash2Icon } from "lucide-react";
import { msg, T, useGT, useMessages } from "gt-react";
import { type FormEvent, useState } from "react";

import { cn } from "../../lib/utils";
import { useEnvironmentQuery } from "../../state/query";
import { usePreparedConnection } from "../../state/session";
import { useAtomCommand } from "../../state/use-atom-command";
import { videoEnvironment } from "../../state/video";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Spinner } from "../ui/spinner";
import { stackedThreadToast, toastManager } from "../ui/toast";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { pickFootage, useMediaImport } from "./useMediaImport";

type Shelf = VideoStyleCategory | "all";

const SHELVES: ReadonlyArray<{ readonly id: VideoStyleCategory; readonly label: string }> = [
  { id: "learned", label: msg("My styles") },
  { id: "youtube", label: msg("YouTube") },
  { id: "talking-head", label: msg("Talking head") },
  { id: "shorts", label: msg("Shorts") },
];

const SUMMARIES: Readonly<Record<string, string>> = {
  marquee: msg("A lime word slides behind the speaker."),
  parallax: msg("Silver type, a dial and a full-screen data scene."),
  helix: msg("A green ribbon winds between numbered notes."),
  overprint: msg("Retro posters change with each phrase."),
  dispatch: msg("Paper cutouts and blue headlines tell a story."),
  field_notes: msg("Handwritten notes beside a tilted photo."),
  garnet: msg("A burgundy studio with a gold point of light."),
  impact: msg("Blue headlines and punchy word-by-word captions."),
  gilded: msg("Serif quotes and gold karaoke captions."),
  youtube_default: msg("A calm video essay with chapters along the bottom edge."),
  apple_green: msg("The speaker cut out on flat green, one huge thought at a time."),
  blue_desk: msg("Prints, index cards and sticky notes on a cobalt desk."),
  paper_collage: msg("Torn paper and cut-out letters, moved by hand."),
  green_board: msg("Chalk on a school board, written as you speak."),
  screen_graphics: msg("An old one-bit desktop where a cursor tells the story."),
  side_panel: msg("A quiet column of notes that never leaves the speaker."),
  blueprint: msg("A drafting sheet with dimensions and leader lines."),
  talking_head_explainer: msg("A yellow marker underlines and circles right on the footage."),
  talking_head_1: msg("A film: letterbox, serif title cards, slow push in."),
  talking_head_3: msg("A red poster with condensed type, cut on the beat."),
  talking_head_4: msg("A magazine cover that comes alive around the speaker."),
  talking_head_ins_1: msg("Hard cuts to full-screen colour cards."),
  talking_head_ins_2: msg("Your points print out as a till receipt."),
  tiktok_raw: msg("Looks typed in the app, with no motion graphics."),
  pink_panel: msg("A bubblegum panel with daisies above the speaker."),
  cartoon_3d_shorts: msg("A toy world with fat bouncing letters and a television."),
};

const LINK = /^https?:\/\/\S+$/iu;

export type ReferenceSource = { readonly url: string } | { readonly fileName: string };

export function VideoStylesDialog(props: {
  readonly environmentId: EnvironmentId;
  /** Null until the chat has a folder; then a file cannot be added yet. */
  readonly cwd: string | null;
  readonly current: string | null;
  readonly onPick: (style: string | null) => void;
  readonly onLearn: (source: ReferenceSource) => void;
  readonly onClose: () => void;
}) {
  const { environmentId, cwd, onClose } = props;
  const gt = useGT();
  const m = useMessages();
  const { data, error, refresh } = useEnvironmentQuery(
    videoEnvironment.styles({ environmentId, input: {} }),
  );
  const removeStyle = useAtomCommand(videoEnvironment.removeStyle, { reportFailure: false });
  const canRemove = useAtomValue(videoEnvironment.removeStyle.permissionAtom(environmentId));
  const [shelf, setShelf] = useState<Shelf>("all");
  const [picked, setPicked] = useState(props.current);
  const styles = data?.styles ?? [];
  const selected = styles.find(({ id }) => id === picked);
  const shelves = SHELVES.map(({ id, label }) => ({
    id,
    label,
    styles: styles.filter(({ category }) => category === id),
  })).filter((entry) => entry.styles.length > 0);

  const remove = async (id: string) => {
    const result = await removeStyle({ environmentId, input: { id } });
    if (result._tag === "Success") {
      setPicked(null);
      refresh();
    } else if (!isAtomCommandInterrupted(result)) {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: gt`Could not remove the style`,
          description: thrownErrorMessage(squashAtomCommandFailure(result), m) ?? "",
        }),
      );
    }
  };

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogPopup className="max-w-5xl">
        <DialogHeader>
          <DialogTitle>
            <T>Video styles</T>
          </DialogTitle>
          <DialogDescription>
            <T>Each one has its own layout, type and motion. Point at a style to see it move.</T>
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="flex flex-col gap-6">
            <LearnRow environmentId={environmentId} cwd={cwd} onLearn={props.onLearn} />
            {shelves.length > 1 ? (
              <ToggleGroup
                aria-label={gt`Category`}
                value={[shelf]}
                onValueChange={([value]) => {
                  const next = (value as Shelf | undefined) ?? "all";
                  setShelf(next);
                  if (next !== "all" && selected?.category !== next) setPicked(null);
                }}
              >
                <Toggle value="all">
                  <T>All</T>
                </Toggle>
                {shelves.map(({ id, label }) => (
                  <Toggle key={id} value={id}>
                    {m(label)}
                  </Toggle>
                ))}
              </ToggleGroup>
            ) : null}
            {data === null ? (
              error === null ? (
                <div className="flex h-60 items-center justify-center">
                  <Spinner size="lg" />
                </div>
              ) : (
                <p role="alert" className="text-muted-foreground text-sm">
                  {error}
                </p>
              )
            ) : null}
            {shelves
              .filter(({ id }) => shelf === "all" || shelf === id)
              .map(({ id, label, styles: shown }) => (
                <section key={id} aria-label={m(label)} className="flex flex-col gap-3">
                  <h3 className="font-medium text-sm">{m(label)}</h3>
                  <div
                    className={cn(
                      "grid gap-x-3 gap-y-4",
                      shown.every(({ format }) => format === "horizontal")
                        ? "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4"
                        : "grid-cols-3 sm:grid-cols-4 lg:grid-cols-6",
                    )}
                  >
                    {shown.map((style) => (
                      <StyleTile
                        key={style.id}
                        style={style}
                        environmentId={environmentId}
                        selected={style.id === picked}
                        onSelect={() => setPicked(style.id)}
                      />
                    ))}
                  </div>
                </section>
              ))}
          </div>
        </DialogPanel>
        <DialogFooter>
          <p dir="auto" className="me-auto min-w-0 self-center text-pretty text-sm">
            {selected ? (
              <>
                <span className="font-medium">{selected.name}</span>{" "}
                <span className="text-muted-foreground">
                  {m(SUMMARIES[selected.id] ?? selected.summary)}
                </span>
              </>
            ) : (
              <span className="text-muted-foreground">
                <T>Pick a style</T>
              </span>
            )}
          </p>
          {props.current === null ? null : (
            <Button
              variant="ghost-muted"
              onClick={() => {
                props.onPick(null);
                onClose();
              }}
            >
              <T>No style</T>
            </Button>
          )}
          {selected?.category === "learned" ? (
            <Button
              variant="ghost-muted"
              disabled={!canRemove}
              aria-label={gt`Remove ${{ name: selected.name }}`}
              onClick={() => void remove(selected.id)}
            >
              <Trash2Icon />
              <T>Remove</T>
            </Button>
          ) : null}
          <Button
            disabled={!selected}
            onClick={() => {
              if (selected) props.onPick(selected.id);
              onClose();
            }}
          >
            <T>Use this style</T>
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function StyleTile(props: {
  readonly style: VideoStyleView;
  readonly environmentId: EnvironmentId;
  readonly selected: boolean;
  readonly onSelect: () => void;
}) {
  const { style, selected } = props;
  const [pointed, setPointed] = useState(false);
  const url = useStyleUrl(props.environmentId);
  const clip = url(style.clipUrl);
  const poster = url(style.posterUrl);
  return (
    <button
      type="button"
      aria-pressed={selected}
      className="group flex min-w-0 cursor-pointer flex-col gap-1.5 rounded-lg text-start outline-none"
      onClick={props.onSelect}
      onPointerEnter={() => setPointed(true)}
      onPointerLeave={() => setPointed(false)}
      onFocus={() => setPointed(true)}
      onBlur={() => setPointed(false)}
    >
      <span
        className={cn(
          "relative block w-full overflow-hidden rounded-lg bg-muted",
          style.format === "vertical" ? "aspect-[9/16]" : "aspect-video",
        )}
      >
        {poster ? (
          <img
            src={poster}
            alt=""
            loading="lazy"
            className="absolute inset-0 size-full object-cover"
          />
        ) : null}
        {clip && (pointed || selected) ? (
          <video
            src={clip}
            muted
            autoPlay
            loop
            playsInline
            aria-hidden
            className="absolute inset-0 size-full object-cover"
          />
        ) : null}
        <span
          className={cn(
            "absolute inset-0 rounded-lg ring-inset group-focus-visible:ring-3 group-focus-visible:ring-ring",
            selected && "ring-3 ring-primary",
          )}
        />
      </span>
      <span dir="auto" className={cn("truncate text-sm", selected && "font-medium")}>
        {style.name}
      </span>
    </button>
  );
}

export function useStyleUrl(environmentId: EnvironmentId) {
  const connection = usePreparedConnection(environmentId);
  return (relativeUrl: string | null) =>
    relativeUrl === null || connection._tag === "None"
      ? null
      : resolveAssetUrl(connection.value.httpBaseUrl, relativeUrl);
}

function LearnRow(props: {
  readonly environmentId: EnvironmentId;
  readonly cwd: string | null;
  readonly onLearn: (source: ReferenceSource) => void;
}) {
  const { environmentId, cwd } = props;
  const gt = useGT();
  const [link, setLink] = useState("");
  const media = useMediaImport(environmentId, cwd ?? "");
  const isLink = LINK.test(link.trim());
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (isLink) props.onLearn({ url: link.trim() });
  };
  const pickFile = () =>
    pickFootage(async ([file]) => {
      if (!file) return;
      const [added] = await media.addFiles("copy-this", [file]);
      if (added !== undefined) props.onLearn({ fileName: added });
    }, "video/*");
  return (
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-xl border bg-card p-4">
      <div className="flex flex-col gap-0.5">
        <h3 className="font-medium text-sm">
          <T>Learn a style from a video</T>
        </h3>
        <p className="text-muted-foreground text-sm">
          <T>
            Paste a link or choose a file. The layout, type and motion are rebuilt as a style of
            your own.
          </T>
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-52 flex-1">
          <Input
            type="url"
            inputMode="url"
            aria-label={gt`Link to a video`}
            placeholder="https://…"
            value={link}
            onChange={(event) => setLink(event.currentTarget.value)}
          />
        </div>
        <Button type="submit" disabled={!isLink}>
          <T>Learn the style</T>
        </Button>
        {cwd === null ? null : (
          <Button type="button" variant="outline" disabled={!media.canImport} onClick={pickFile}>
            {media.uploading ? <Spinner /> : <FileVideoIcon />}
            {media.uploading ? (
              `${Math.round(media.uploading.progress * 100)}%`
            ) : (
              <T>Choose a file</T>
            )}
          </Button>
        )}
      </div>
    </form>
  );
}
