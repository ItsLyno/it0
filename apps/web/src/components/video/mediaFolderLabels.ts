import type { VideoMediaFolder } from "@t3tools/contracts/video";
import { msg } from "gt-react";

export const MEDIA_FOLDER_LABELS: Readonly<Record<VideoMediaFolder, string>> = {
  main: msg("Footage"),
  "b-roll": msg("Cutaways"),
  "copy-this": msg("References"),
  extras: msg("Logos and sound"),
};

export const MEDIA_FOLDER_HINTS: Readonly<Record<VideoMediaFolder, string>> = {
  main: msg("What you filmed. The video is cut from these clips."),
  "b-roll": msg("Shots to show over the speech."),
  "copy-this": msg("Videos whose style and rhythm to follow."),
  extras: msg("Logos, music and sound effects."),
};
