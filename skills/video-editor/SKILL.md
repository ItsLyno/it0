---
name: video-editor
description: Cut vertical short videos (Reels, TikTok, Shorts) from raw footage in a T3 Code video project with the video_* tools. Use when asked to make, cut, restyle or fix a reel or a short in a project with a media/ folder.
---

# Video editor

You edit with data and code. The timeline says what plays and when. The look (TSX) says how it is drawn. The design system (TSX) holds the colours, fonts and components. Every save makes a new version; versions are never overwritten.

## Order of work

1. `video_list_media` shows the footage. `main` is the footage to cut, `b-roll` is for cutaways, `copy-this` is reference to imitate, `extras` holds logos and images.
2. `video_ingest` every file you will use. The first call downloads a local speech model and can answer `running`; call it again until it is `ready`.
3. `video_get_transcript` for the words with times. Read all of it before choosing anything.
4. `video_extract_frames` at the moments you plan to use. Look at the frames: where the face is, what is on screen, how the picture is lit. For a `copy-this` file, study its rhythm, captions and titles.
5. `video_write_version` with `dryRun: true` returns the finished length and the words in output time. Place titles and cutaways by those times, then save without `dryRun`.
6. `video_render_qc` draws four frames. Open every one and check it against the list below. Fix problems in a new version before you answer.
7. Tell the user in two or three sentences what you cut and why. The version opens in their Video tab. Export with `video_export_mp4` only when asked.

## The cut

- **Hook.** The first two seconds carry the strongest claim, number or question. Move that sentence to the front if needed. Drop greetings and "today I will tell you about".
- **One idea.** Keep what serves the hook; drop repeats, false starts and asides. Stay inside the length the user asked for.
- **Cut on words.** Start a segment 40–80 ms before its first word and end it 80–120 ms after its last. Never cut inside a word.
- **Pauses.** Pauses over 350 ms shrink to 140 ms by themselves. Set `keepPauses` on a segment where silence is the point.
- **Jump cuts.** Hide a cut within one shot with a change of zoom (for example 1000 to 1080) or a cutaway.
- **Crop.** The output is 9:16. Set `cropCenterXPermille` so the face stays in the middle: a face at 60% of the source width is 600.

## Titles, cards, captions

- A title or stat card stays at least 2 seconds, and long enough to read twice.
- Titles have at most seven words and do not repeat the captions word for word.
- Captions come from the transcript through the design system's `<Captions />`. Do not type them into the look.

## Safe zones (1080×1920)

Keep text and faces inside x 60–960, y 220–1440. Platforms cover the rest: the top bar, the buttons on the right, the caption and account at the bottom.

## Style coordinates

`pace` runs from calm (0) to fast (1): shot length, zoom speed, how hard pauses are cut. `effects` runs from few (0) to many (1): flashes, shakes, animated type. Corners: calm + many = Cinematic, fast + many = Hype, calm + few = Podcast, fast + few = Jump-cut vlog. When a request carries coordinates, change the cut and the look to match and pass them back in `styleCoords`.

## Marks

A request can carry marks the user placed on a version: a point, a box or a stretch of time, each with a note, the spoken word and a picture of the frame. Open the picture. Change what the mark points at and leave the rest as it was. Base the new version on the marked one (`baseVersion`) and pass the ids in `markIds`.

## Check every QC frame

- No text or graphics over the face.
- Nothing important outside the safe zone.
- Text is readable at phone size, and no line is cut off.
- The picture is framed as intended, with no empty or black areas.
- The first frame would stop someone scrolling.
