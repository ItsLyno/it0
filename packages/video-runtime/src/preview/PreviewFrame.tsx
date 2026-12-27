import { Player, type PlayerRef } from "@remotion/player";
import { useEffect, useRef, useState, type RefObject } from "react";
import { framesOf, LookFrame } from "../LookFrame.tsx";
import type { FrameMessage, ParentMessage, ShownVersion } from "./protocol.ts";

type Shown = { version: ShownVersion; initialFrame: number };

function tell(message: FrameMessage) {
  window.parent.postMessage(message, "*");
}

export function PreviewFrame() {
  const [shown, setShown] = useState<Shown | null>(null);
  const [rate, setRate] = useState(1);
  const player = useRef<PlayerRef>(null);
  const frame = useRef(0);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- listens to the embedding window
  useEffect(() => {
    const onMessage = (event: MessageEvent<ParentMessage>) => {
      if (event.source !== window.parent) return;
      const message = event.data;
      switch (message.type) {
        case "show": {
          const { type: _, ...version } = message;
          const initialFrame = Math.min(frame.current, framesOf(version.timeline) - 1);
          setShown({ version, initialFrame });
          break;
        }
        case "seek":
          frame.current = message.frame;
          player.current?.seekTo(message.frame);
          break;
        case "play":
          player.current?.play();
          break;
        case "pause":
          player.current?.pause();
          break;
        case "rate":
          setRate(message.rate);
          break;
        case "sound":
          player.current?.setVolume(message.volume);
          if (message.muted) player.current?.mute();
          else player.current?.unmute();
          break;
      }
    };
    window.addEventListener("message", onMessage);
    tell({ type: "ready" });
    return () => window.removeEventListener("message", onMessage);
  }, []);

  const onFrame = (next: number) => {
    frame.current = next;
    tell({ type: "frame", frame: next });
  };

  if (!shown) return null;
  return (
    <VersionPlayer
      key={`${shown.version.source}\n${shown.version.design}`}
      {...shown}
      rate={rate}
      player={player}
      onFrame={onFrame}
    />
  );
}

type VersionPlayerProps = Shown & {
  rate: number;
  player: RefObject<PlayerRef | null>;
  onFrame: (frame: number) => void;
};

function VersionPlayer({ version, initialFrame, rate, player, onFrame }: VersionPlayerProps) {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes to the Remotion player
  useEffect(() => {
    const current = player.current;
    if (!current) return;
    const onFrameUpdate = (event: { detail: { frame: number } }) => onFrame(event.detail.frame);
    const onPlay = () => tell({ type: "playing", playing: true });
    const onStop = () => tell({ type: "playing", playing: false });
    current.addEventListener("frameupdate", onFrameUpdate);
    current.addEventListener("play", onPlay);
    current.addEventListener("pause", onStop);
    current.addEventListener("ended", onStop);
    return () => {
      current.removeEventListener("frameupdate", onFrameUpdate);
      current.removeEventListener("play", onPlay);
      current.removeEventListener("pause", onStop);
      current.removeEventListener("ended", onStop);
    };
  }, [player, onFrame]);

  const { timeline } = version;
  return (
    <Player
      ref={player}
      component={LookFrame}
      inputProps={version}
      durationInFrames={framesOf(timeline)}
      fps={timeline.fps}
      compositionWidth={timeline.width}
      compositionHeight={timeline.height}
      initialFrame={initialFrame}
      playbackRate={rate}
      style={{ width: "100%", height: "100%" }}
      errorFallback={renderLookError}
    />
  );
}

const renderLookError = ({ error }: { error: Error }) => <LookError message={error.message} />;

function LookError({ message }: { message: string }) {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reports to the embedding window
  useEffect(() => tell({ type: "error", message }), [message]);
  return (
    <div role="alert" style={{ color: "#fca5a5", font: "14px system-ui", padding: 16 }}>
      {message}
    </div>
  );
}
