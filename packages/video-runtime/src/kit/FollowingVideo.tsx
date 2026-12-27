import { useEffect, useRef, type CSSProperties } from "react";
import type { MediaFile } from "./media.ts";

const SEEK_BEYOND_SECONDS = 0.25;
const PAUSED_TOLERANCE_SECONDS = 0.01;
const CATCH_UP = 3;
const MAX_CATCH_UP = 0.5;

const leaders = new Map<string, HTMLVideoElement>();

export function useLeader(segmentId: string | undefined) {
  const box = useRef<HTMLDivElement>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hands the browser's video element to its follower
  useEffect(() => {
    const video = box.current?.querySelector("video");
    if (segmentId === undefined || !video) return;
    leaders.set(segmentId, video);
    return () => {
      if (leaders.get(segmentId) === video) leaders.delete(segmentId);
    };
  }, [segmentId]);
  return box;
}

export function FollowingVideo({
  segmentId,
  file,
  sourceMs,
  style,
}: {
  segmentId: string;
  file: MediaFile;
  sourceMs: number;
  style: CSSProperties;
}) {
  const element = useRef<HTMLVideoElement>(null);
  const startsAt = (file.startsAtMs ?? 0) / 1000;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keeps two browser video elements in step
  useEffect(() => {
    const video = element.current;
    const leader = leaders.get(segmentId);
    if (!video) return;
    const follow = () => {
      if (!leader || leader.paused) {
        video.pause();
        const target = Math.max(0, sourceMs / 1000 - startsAt);
        if (Math.abs(video.currentTime - target) > PAUSED_TOLERANCE_SECONDS) {
          video.currentTime = target;
        }
        return;
      }
      const behind = leader.currentTime - startsAt - video.currentTime;
      if (Math.abs(behind) > SEEK_BEYOND_SECONDS && !video.seeking) video.currentTime += behind;
      const catchUp = Math.min(MAX_CATCH_UP, Math.max(-MAX_CATCH_UP, behind * CATCH_UP));
      video.playbackRate = leader.playbackRate * (1 + catchUp);
      if (video.paused) video.play().catch(() => undefined);
    };
    follow();
    leader?.addEventListener("pause", follow);
    leader?.addEventListener("playing", follow);
    return () => {
      leader?.removeEventListener("pause", follow);
      leader?.removeEventListener("playing", follow);
    };
  }, [segmentId, sourceMs, startsAt]);
  return <video ref={element} src={file.url} muted playsInline preload="auto" style={style} />;
}
