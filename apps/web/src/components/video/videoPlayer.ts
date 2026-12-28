import type { FrameMessage, ParentMessage, ShownVersion } from "@t3tools/video-runtime/protocol";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { useStableCallback } from "~/hooks/useStableCallback";
import { useOwnerWindow } from "~/lib/ownerWindow";

export type FrameStore = {
  readonly get: () => number;
  readonly set: (frame: number) => void;
  readonly subscribe: (listener: () => void) => () => void;
};

function createFrameStore(): FrameStore {
  const listeners = new Set<() => void>();
  let current = 0;
  return {
    get: () => current,
    set: (frame) => {
      if (frame === current) return;
      current = frame;
      for (const listener of listeners) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** Only what draws the playhead reads this; it changes with every played frame. */
export function useVideoFrame<A>(store: FrameStore, select: (frame: number) => A): A {
  return useSyncExternalStore(store.subscribe, () => select(store.get()));
}

export function useVideoPlayer(shown: ShownVersion | null) {
  const iframe = useRef<HTMLIFrameElement>(null);
  const [frames] = useState(createFrameStore);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rate, setRate] = useState(1);
  const [volume, setVolumeState] = useState(1);
  const [muted, setMutedState] = useState(false);
  const lastAudibleVolume = useRef(1);
  const view = useOwnerWindow();

  const send = (message: ParentMessage) => iframe.current?.contentWindow?.postMessage(message, "*");

  const onMessage = useStableCallback((event: MessageEvent<FrameMessage>) => {
    if (iframe.current === null || event.source !== iframe.current.contentWindow) return;
    const message = event.data;
    if (message.type === "ready") setReady(true);
    else if (message.type === "frame") frames.set(message.frame);
    else if (message.type === "playing") setPlaying(message.playing);
    else setError(message.message);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- listens to the sandboxed player frame
  useEffect(() => {
    view.addEventListener("message", onMessage);
    return () => view.removeEventListener("message", onMessage);
  }, [view, onMessage]);

  const [sent, setSent] = useState<ShownVersion | null>(null);
  if (ready && shown !== null && shown !== sent) {
    setSent(shown);
    setError(null);
    setPlaying(false);
  }
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hands the shown version to the sandboxed player frame
  useEffect(() => {
    if (sent !== null) {
      iframe.current?.contentWindow?.postMessage({ type: "show", ...sent }, "*");
    }
  }, [sent]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- syncs volume and mute state with the sandboxed player frame
  useEffect(() => {
    if (sent !== null) {
      iframe.current?.contentWindow?.postMessage({ type: "sound", volume, muted }, "*");
    }
  }, [sent, volume, muted]);
  const hasShown = shown !== null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- pauses the sandboxed player frame when no version is shown
  useEffect(() => {
    if (!hasShown) {
      iframe.current?.contentWindow?.postMessage({ type: "pause" }, "*");
    }
  }, [hasShown]);

  const lastFrame = shown
    ? Math.max(0, Math.ceil((shown.timeline.durationMs * shown.timeline.fps) / 1_000) - 1)
    : 0;
  return {
    iframe,
    frames,
    ready: ready && sent !== null,
    playing,
    error,
    rate,
    volume,
    muted,
    toggle: () => {
      if (!playing && frames.get() >= lastFrame) send({ type: "seek", frame: 0 });
      send({ type: playing ? "pause" : "play" });
    },
    pause: () => send({ type: "pause" }),
    seek: (frame: number) => {
      const target = Math.min(lastFrame, Math.max(0, Math.round(frame)));
      frames.set(target);
      send({ type: "seek", frame: target });
    },
    setRate: (next: number) => {
      setRate(next);
      send({ type: "rate", rate: next });
    },
    setVolume: (next: number) => {
      const clamped = Math.min(1, Math.max(0, next));
      if (clamped > 0) lastAudibleVolume.current = clamped;
      setVolumeState(clamped);
      setMutedState(clamped === 0);
    },
    toggleMute: () => {
      if (muted || volume === 0) {
        const restored = lastAudibleVolume.current > 0 ? lastAudibleVolume.current : 1;
        setVolumeState(restored);
        setMutedState(false);
      } else {
        setMutedState(true);
      }
    },
  };
}

export type VideoPlayer = ReturnType<typeof useVideoPlayer>;
