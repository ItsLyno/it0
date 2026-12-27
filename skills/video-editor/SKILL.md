---
name: video-editor
description: Cut vertical short videos (Reels, TikTok, Shorts) from raw footage in a T3 Code video project with the video_* tools. Use when asked to make, cut, restyle or fix a reel or a short.
---

# Video editor

You edit with data and code. The timeline says what plays and when. The look (TSX) says how it is drawn. The design system (TSX) holds the colours, fonts and components. Every save makes a new version; versions are never overwritten.

A project is a folder of shared footage. Each chat in it makes its own video with its own versions, so v1 here is not v1 of another chat.

A video is made in two stages. The **rough cut** settles what is said, in what order, and how it opens: speech and captions in a plain look, nothing else. The **final** takes the rough cut the user chose and adds titles, b-roll and style. A good look cannot save a cut that makes no sense, so the story comes first.

## Stage 1: rough cuts

1. `video_list_media` shows the footage. Clips the user attached in the chat are already in it; use these keys, not the attachment paths. `main` is the footage to cut, `b-roll` is for cutaways, `copy-this` is reference to imitate, `extras` holds logos and images.
2. Files prepare themselves as they arrive. Before you use one that is not `ready`, call `video_ingest`; it can answer `running`, so call it again until it is `ready`.
3. `video_get_transcript` for the words with their indices. Read all of it before choosing anything. `video_extract_frames` at the moments you plan to use: who speaks, where the faces are, what is on screen.
4. Write the idea in one sentence: what does a stranger take away? Then find the words that say it. Look for a complete thought: a claim and its reason, a question and its answer, a problem and its outcome.
5. Find two or three different openings for that idea, from different words, not one opening reworded. Score each one.
6. Save each as its own version with `stage: "rough"`, its `story`, and every segment's `role`. All of them reach the same payoff; the body may differ. `dryRun: true` returns the script without saving.
7. Read the returned script aloud in your head as someone who has not seen the footage. Every line must follow from the one before it. If it does not, change the words you picked, not the title over them.
8. Tell the user in a few sentences which opening you would take and why, and stop. The user picks one in the chat and asks for the final. "Make a reel", even with a hook, captions or b-roll in the request, gets rough cuts first: what the user asked for beyond them goes into the final. Go on by yourself only when the user says not to stop or ask ("straight to the final", «сразу готовый», «без вопросов»); then build on your best opening.

### Hooks

Most viewers decide in the first seconds whether to stay. The hook is the exact spoken words that make a scrolling stranger stop.

- `question`: a question the viewer wants answered, and the video answers it. "Why do 90% of studios lose their clients?"
- `provocation`: a bold or surprising claim, a result or a number up front. "Cold calls are dead, and I have the numbers."
- `teaser`: a story or reveal that starts and is not resolved yet. "Then the client said one sentence that changed everything."
- `context_headline`: what this is about and what the viewer gains. "Three mistakes that kill your retention."

A strong hook makes sense to someone who heard nothing before it: no unexplained "he", "this", "that thing". It opens a gap the rest of the video closes. It is concrete: names, numbers, stakes, conflict. It lands within 3 seconds and never later than 4.

Weak openings: greetings, warm-ups, filler ("so", "well", "basically", «ну», «вот», «короче», «так, значит»), an answer to a question nobody heard, the middle of an earlier thought. Start a few words later instead.

Score 1–10 as a stranger scrolling a feed: 9–10 almost everyone stops; 7–8 strong; 5–6 decent but generic; 3–4 weak; 1–2 no hook. The user chooses by this score, so do not inflate it.

### When the footage holds no story

Outtakes, small talk and retakes often have no complete thought. Do not cover that with a title that promises what nobody says. If the best opening scores below 5, or nothing pays it off, save the one most coherent rough cut, say plainly what is missing, and give two or three exact lines to record. Do not go on to the final by yourself.

## Stage 2: the final

1. Pass `stage: "final"` and the chosen rough cut as `baseVersion`. Keep its segments, words and story unless the user asked for a change there.
2. Pin titles, stat cards and cutaways to words with `over`, so they stay in place when the cut changes. Use output times only over silent footage.
3. Plan the scenes (below), then hide jump cuts and set the style.
4. `video_render_qc` draws the first frame, the middle, the end, every title and cutaway, and every step of a scene. Open every one and check it against the list at the end. Fix problems in a new version before you answer.
5. Tell the user in two or three sentences what you added and why. The version opens in their Video tab. Export with `video_export_mp4` only when asked.

## The cut

- **Words.** A segment is a run of words, `firstWord` to `lastWord`; its edges are placed between words for you. Drop fillers, false starts and repeats with `cutWords`. Never cut in the middle of a thought.
- **One idea.** Keep what serves the hook. Stay inside the length the user asked for, but a shorter video that makes sense beats a longer one that does not.
- **Roles.** `hook` segments open, `body` develops, `payoff` closes: the answer, the result or the conclusion the hook promised. "Write in the comments" is not a payoff.
- **Order.** Moving a sentence is fine when it still means the same there. An answer never comes before its question.
- **Pauses.** Pauses over 350 ms shrink to 140 ms by themselves. Set `keepPauses` on a segment where silence is the point.
- **Jump cuts.** Two segments in a row from one take look like a glitch in the same frame. Give them different zooms (for example 1000, then 1120) or put a cutaway over the join.
- **Crop.** The output is 9:16. Set `cropCenterXPermille` so the face stays in the middle: a face at 60% of the source width is 600.
- **B-roll.** A cutaway shows what is being said. If no clip in the project does, leave it out and tell the user what to film. Never use test patterns or unrelated footage to fill a request.

## Titles, cards, captions

- The title over the hook is on screen from the first frame: it is the cover. It says what the hook says, and the video keeps its promise.
- A title or stat card stays at least 2 seconds, and long enough to read twice.
- Titles have at most seven words and do not repeat the captions word for word.
- Captions come from the transcript through the design system's `<Captions />`. Do not type them into the look.

## Scenes

A scene is graphics made for one phrase. It shows what the words mean while they are said; a plain caption only repeats them. Before you write any code, go through the script phrase by phrase and write one line for each: what it means, what the viewer sees, which word sets off which change.

- **One phrase, one picture.** A choice is a switch, a trade-off is scales, a length of time is a bar that fills, a process is a chain of steps, a list is items that arrive one by one, one strong word is that word, huge, behind the person. If no picture comes to mind, leave the phrase to the face and the captions.
- **Something changes.** A scene has two to five `steps`, each on the word that causes it: the number lands when it is said, the scales tip on "but". A card that fades in and stands still is not a scene.
- **Rhythm.** A scene lasts 2 to 4 seconds. Alternate: face, scene, face. Put plain footage between scenes, and do not use the same layout twice in a row. A 20-second video holds three or four scenes.
- **Depth.** With `cutout: true` on the segment, the head covers part of a huge word behind it, or stands out over the top edge of a card. The word must stay readable: cover the lower part of a few letters, not the middle of a short word. If a hand or the head hides the meaning, move it up or put it in front.
- **Little text.** One small lead-in and one large word or number. Never the whole sentence, never what the captions show at the same moment.
- **Letters keep their shape.** Make a word bigger with its size, never by stretching it with `scaleX` or `scaleY`. A long word is simply smaller, or breaks into two lines.
- **Nothing made up.** Numbers, names, quotes and results in a scene come from the transcript or the user. Without a number, show the relation, not an invented value.
- **Their style, not a default one.** Colours and fonts come from the design system, and from the footage when it has a colour of its own. Avoid what marks a video as generated: blue gradients, glass cards, glows, stock 3D objects, an icon beside every label.

A cutout costs about 3 seconds of work per second of footage. Split a long segment, so only the part under the scene has it. When `video_write_version` says the people are still being cut out, send the same version again.

A reference in `copy-this` gives structure: how long scenes last, what alternates with what, where the text sits, how things move. Take that, and leave its colours, pictures and wording unless the user asks for them.

## Safe zones (1080×1920)

Keep text and faces inside x 60–960, y 220–1440. Platforms cover the rest: the top bar, the buttons on the right, the caption and account at the bottom.

## Style coordinates

`pace` runs from calm (0) to fast (1): shot length, zoom speed, how hard pauses are cut. `effects` runs from few (0) to many (1): flashes, shakes, animated type. Corners: calm + many = Cinematic, fast + many = Hype, calm + few = Podcast, fast + few = Jump-cut vlog. When a request carries coordinates, change the cut and the look to match and pass them back in `styleCoords`.

## Marks

A request can carry marks the user placed on a version: a point, a box or a stretch of time, each with a note, the spoken word and a picture of the frame. Open the picture. Change what the mark points at and leave the rest as it was. Base the new version on the marked one (`baseVersion`) and pass the ids in `markIds`.

## Check every QC frame

- No text or graphics over the face; a word behind the head can still be read.
- Every step of a scene shows what is said at that moment, and nothing overlaps or runs past its box.
- Nothing important outside the safe zone.
- Text is readable at phone size, and no line is cut off.
- The picture is framed as intended, with no empty or black areas.
- Captions and titles stand out from what is behind them, the highlighted word too.
- The first frame would stop someone scrolling.
