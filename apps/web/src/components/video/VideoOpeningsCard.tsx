import { videoFinishRequest } from "@t3tools/client-runtime/video-stage";
import type { VideoHookKind, VideoVersionMeta } from "@t3tools/contracts/video";
import { msg, T, useGT, useMessages, Var } from "gt-react";
import { type ReactNode, useId, useState } from "react";

import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Radio, RadioGroup } from "../ui/radio-group";

const KINDS: Readonly<Record<VideoHookKind, string>> = {
  question: msg("Question"),
  provocation: msg("Bold claim"),
  teaser: msg("Teaser"),
  context_headline: msg("Topic up front"),
};

/** The rough cuts to choose from: picking one plays it, the button builds the final on it. */
export function VideoOpeningsCard(props: {
  readonly choices: ReadonlyArray<VideoVersionMeta>;
  readonly shown: number;
  readonly canSend: boolean;
  readonly style: ReactNode;
  readonly chosenStyle: string | null;
  readonly onSelect: (version: number) => void;
  readonly onSend: (text: string) => Promise<void>;
}) {
  const { choices } = props;
  const gt = useGT();
  const [sending, setSending] = useState(false);
  const chosen = choices.find(({ version }) => version === props.shown)?.version ?? null;
  const send = async (version: number) => {
    setSending(true);
    await props.onSend(videoFinishRequest(version, props.chosenStyle)).catch(() => undefined);
    setSending(false);
  };
  return (
    <section
      aria-label={gt`Rough cuts`}
      className="my-3 flex max-w-lg flex-col gap-3 rounded-xl border bg-card p-4"
    >
      <header className="flex items-center gap-2 text-sm">
        <h3 className="font-medium">
          {choices.length > 1 ? <T>Choose the opening</T> : <T>Rough cut</T>}
        </h3>
        <span className="ms-auto text-muted-foreground text-xs">
          <T>Pick one to watch it</T>
        </span>
      </header>
      <RadioGroup
        aria-label={gt`Opening`}
        value={chosen}
        onValueChange={(version: number) => props.onSelect(version)}
      >
        {choices.map((choice) => (
          <Opening key={choice.version} choice={choice} />
        ))}
      </RadioGroup>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <div className="me-auto min-w-0">{props.style}</div>
        <Button
          size="sm"
          disabled={chosen === null || sending || !props.canSend}
          onClick={() => chosen !== null && void send(chosen)}
        >
          {chosen === null ? (
            <T>Build the final</T>
          ) : (
            <T>
              Build the final from v<Var>{chosen}</Var>
            </T>
          )}
        </Button>
      </div>
    </section>
  );
}

function Opening({ choice }: { readonly choice: VideoVersionMeta }) {
  const m = useMessages();
  const id = useId();
  const { version, story, summary } = choice;
  return (
    <div className="flex items-start gap-3">
      <Radio id={id} value={version} className="mt-0.5" />
      <label htmlFor={id} className="flex min-w-0 flex-1 cursor-pointer flex-col gap-1 text-sm">
        <span dir="auto" className="text-pretty">
          {story?.hookLine || summary}
        </span>
        {story ? (
          <>
            <span className="flex items-center gap-1.5 text-muted-foreground text-xs">
              <span className="tabular-nums">v{version}</span>
              <Badge size="sm" variant="secondary">
                {m(KINDS[story.hookKind])}
              </Badge>
              <span className="tabular-nums">{story.hookScore}/10</span>
            </span>
            <span dir="auto" className="text-pretty text-muted-foreground text-xs">
              {story.hookReason}
            </span>
          </>
        ) : null}
      </label>
    </div>
  );
}
