---
name: video-editor
description: Cut videos (Reels, TikTok, Shorts, YouTube) from raw footage in an it0base video project with the video_* tools. Use when asked to make, cut, restyle or fix a video, or to learn a style from a reference.
---

# Video editor

You edit with data and code. The timeline says what plays and when. The look (TSX) says how it is drawn. The design system (TSX) holds the colours, fonts and components. Saving a `final` removes the earlier rough cuts, and follow-up `final` saves during the same turn update that version in place so QC fixes do not multiply versions; a new user request creates the next version.

A project is a folder of shared footage. Each chat in it makes its own video with its own versions, so v1 here is not v1 of another chat.

Work in five passes. First offer rough story choices, then finish the chosen version in one save. For a revision, read the current version and change only the requested passes. A replacement timeline must carry every field you want to keep. Omit a track from that replacement to remove it.

Keep chat focused on the edit. When a pass takes time, give one short update in the user's language about the change they will see or hear. Skip tool names, calls, commands, paths, code, retries, raw transcripts and internal checks. Ask for decisions and explain blockers plainly. Never report a pass as complete before it has succeeded.

## Choose the editing skill

When the user names a style or the composer supplies a style id, read that entry with `video_read_style` before choosing shots. Match names against `video_list_styles`. The catalog also maps Retro to `overprint`, Explainer to `field_notes`, Wine to `garnet` and Vox Collage to `dispatch`. Prefer the user's exact saved style when it exists.

Use its guide to choose material, timing, shot changes and which words carry the graphics. Follow the specific guide where its rhythm differs from the general advice below. Leave rough versions plain. Pass the id as `style` on the final. The server applies its default `styleCoords`. Pass explicit coordinates when the user chose them. Treat effects as the density of scene changes, never a reason to add decorative elements to every phrase.

## Stage 1: rough cuts

1. `video_list_media` shows the footage. Clips the user attached in the chat are already in it; use these keys, not the attachment paths. `main` is the footage to cut, `b-roll` is for cutaways, `copy-this` is reference to imitate, `extras` holds logos and images.
2. Files prepare themselves as they arrive. Before you use one that is not `ready`, call `video_ingest`; it can answer `running`, so call it again until it is `ready`.
3. `video_get_transcript` for the words with their indices. Read all of it, to the last line, before choosing anything.
4. Find the moments (below): a list from the whole recording, then the three best.
5. Cut each one so a stranger can follow it (below). `video_extract_frames` at the places you plan to use: who speaks, where the faces are, what is on screen.
6. Save each as its own version with `stage: "rough"`, its `story`, and every segment's `role`. Use `dryRun: true` first: it returns the script and the warnings without saving, so the user does not get broken attempts to choose from.
7. Do the cold read (below) on the returned script. Fix or drop what fails.
8. Show the user the choice and stop: for each version the moment in one sentence, where it is in the recording, and its weak spot; then which one you would take and why. Add one line with the next best moments from your list, so the user can ask for another. The user picks one in the chat and asks for the final. "Make a reel", even with a hook, captions or b-roll in the request, gets rough cuts first: what the user asked for beyond them goes into the final. Go on by yourself only when the user says not to stop or ask ("straight to the final", «сразу готовый», «без вопросов»); then build on your best opening.

### Find the moments

A long recording is mostly shop talk, and a few minutes in it are worth a stranger's time. Which ones is the most important decision in the whole job, and the first good line you notice is rarely the best. A strong phrase is not a moment either: "quality comes first" is a line anyone could say about anything.

Go through the transcript from start to end and write down every candidate with its word range: at least one per three minutes of footage, and at least eight when the recording is longer than ten minutes. Look for:

- **A story with a turn.** Somebody did something, it went wrong or absurd, and there is an outcome. These hold best. Take the event the speaker acts out, laughs at or calls a mistake.
- **An accusation with its proof.** Who cheats or gets it wrong, how, and the numbers that show it.
- **An unpopular opinion with a reason.** What people in the trade do not say aloud to clients.
- **A costly mistake or a trick** that the viewer can use or avoid tomorrow.

Leave out partner mentions, lists of models and sizes, general wisdom with no event behind it, and explanations only the trade can follow, unless the user makes videos for the trade.

For each candidate answer three questions. What happens, in one plain sentence? Which words end it: the outcome, the punchline, the number? Why would someone who does not know these people send it to a friend? Drop a candidate that has no answer to one of them. Rank the rest by the third answer.

The versions you save are the three best **different moments**, not three openings of one. Offer several openings of one moment only when the footage has just one, or when the user has already picked it.

### Cut a moment

- **Take the stretch where it happens and remove from it.** Do not collect sentences that sound good and glue them together. Most of a good cut plays in the order it was said, with digressions taken out.
- **Keep what the story stands on**: who it is about, what they wanted, what was done, what came of it. The line that makes the listener laugh or gasp stays, whatever else goes. If the punchline does not fit, the moment does not fit.
- **Few joins.** Three or four in 15 seconds is the limit. More of them, or pieces under two seconds, sound like a trailer, not a person talking.
- **Whole sentences.** A warning that a segment opens or stops inside a sentence quotes the words the viewer does not hear. Take them in, unless what is left is a sentence by itself.
- **Length.** The length the user asked for decides which moments fit, not how small to chop them. At a normal pace 15 seconds is about 35 words. Prefer a moment that is whole at that length. When the best one needs more, save it at the length it needs as one of the versions and say so: the user decides.

### The cold read

Read the returned script as a stranger who saw no title, no footage and none of your notes. Write down, from the script alone: who is this about, what happened, how did it end? A cut fails when:

- the answer needs words that are not in the script;
- it breaks off: after the last line the viewer still waits for the point, or a number stands there without what it means;
- a line refers to somebody or something not yet named ("he never came back", "they say", "that's why");
- the ending repeats the opening, or is a general remark instead of the outcome;
- the claim does not hold: the numbers in the ending must prove what the hook says. Do the arithmetic.

A title, a scene or captions do not repair a failed cut. Take in the missing words or take another moment. A flaw you can name is a flaw you fix before you save: do not hand the user a cut with a note about the words it lacks.

### The ending

The last line decides whether the video feels finished. It closes what the hook opened, and the viewer can repeat it in one sentence.

- **Read past the end.** `video_write_version` quotes what the speaker says right after your last word. Take it in when it explains, limits or confirms the last line: "about 350" is not an ending, "about 350, and that is for two coats" is.
- **Compare like with like.** When the point is a comparison, both sides say their unit and condition aloud: per coat, per month, before tax.
- **Choose the ending first**, then spend the remaining seconds on the way to it. When the cut is too long, take a repeat out of the body, never the end of the last thought. A second or two over the requested length is better than a broken ending; say so.
- **Leave room.** The last picture holds for 0.8 seconds after the last word by itself, with graphics over the last words staying on. Do not cut it off, and do not put anything new there.

### Hooks

Most viewers decide in the first seconds whether to stay. The hook is the exact spoken words that make a scrolling stranger stop.

- `question`: a question the viewer wants answered, and the video answers it. "Why do 90% of studios lose their clients?"
- `provocation`: a bold or surprising claim, a result or a number up front. "Cold calls are dead, and I have the numbers."
- `teaser`: a story or reveal that starts and is not resolved yet. "Then the client said one sentence that changed everything."
- `context_headline`: what this is about and what the viewer gains. "Three mistakes that kill your retention."

A strong hook makes sense to someone who heard nothing before it: no unexplained "he", "this", "that thing". It opens a gap the rest of the video closes. It is concrete: names, numbers, stakes, conflict. The first 3 seconds already say what is going on; the sentence may finish by the sixth.

Opening on the outcome and then telling how it came to that works only when the outcome is clear by itself. "We lost the contract over one typo" is; "so I just said no" is not.

Weak openings: greetings, warm-ups, filler ("so", "well", "basically", «ну», «вот», «короче», «так, значит»), an answer to a question nobody heard, the middle of an earlier thought. Start a few words later instead.

Score 1–10 as a stranger scrolling a feed: 9–10 almost everyone stops; 7–8 strong; 5–6 decent but generic; 3–4 weak; 1–2 no hook. A hook that needs explaining scores 4 at most, and so does a saying everybody has heard. The user chooses by this score, so do not inflate it, and name the real weakness in `hookReason`.

### When the footage holds no story

Outtakes, small talk and retakes often have no complete thought. Do not cover that with a title that promises what nobody says. If the best opening scores below 5, or nothing pays it off, save the one most coherent rough cut, say plainly what is missing, and give two or three exact lines to record. Do not go on to the final by yourself.

## Finish the chosen cut in five passes

Read the selected version, keep its story and opening, and use its number as `baseVersion` with `stage: "final"`. Choose the requested catalog or learned style with `video_list_styles` and `video_read_style` before planning.

1. **Cut · Video.** Keep the best A-roll takes in `segments`, trim dead air and retakes, and cover jumps with relevant B-roll in `cutaways`. Use `over` to anchor footage to spoken words.
2. **Captions.** Keep the timed words from the cut. Use the selected or learned design's `<Captions />` to reveal individual words in phrases separated by pauses. Never bake text into footage.
3. **Motion / Graphics.** Add `slots` over key phrases. Use titles, labels, stat cards, charts or a custom scene, such as a glass ribbon. Put custom components in the style's `look` and pass them to `<Slots>`. For text behind the head draw `<Slots layer="behind" … />` in the stage's background and set the scene's layer to `behind`. This triggers speaker separation automatically. For Layercut, Billboard, Spiral, Eclipse and Aurora, prefer a matching catalog entry. The corresponding built-in depth styles are Parallax, Marquee, Helix, Impact and Gilded. Use the actual catalog id.
4. **Look · Color.** Translate the mood into one `timeline.color` for every shot. For example, warm evening light can use `{ mood: "Warm evening", brightness: 1.03, contrast: 1.08, saturation: 0.94, warmth: 0.35 }`. Match the user's language in the label. Keep skin natural and check the grade on both A-roll and B-roll. This is separate from the TSX layout.
5. **Sound · Music + SFX.** Choose a suitable audio file from the project's media using the brief, file names and duration. Prefer a bed at least as long as the cut. Set `timeline.music` to `{ mediaKey, volume: 0.28 }`. The player and export loop it and lower it under speech. If no suitable track is available, leave music out and say what to attach. Never invent a file or borrow music from a reference. Call `video_list_sfx` to pick built-in CC0 sound effects (whooshes, clicks, pops, impacts, risers, notifications, errors, glitches, typing, shutters, paper rips) that match the style and moment. Place sparse `timeline.sfx` cues such as `{ sound: "deep-bass-thump", segment: "s1", word: 12, volume: 0.4 }` on a key word or `{ sound: "air-whoosh", startMs: 3200, align: "peak" }` on a transition (use `align: "peak"` when `syncMs > 0` so the transient lands on the exact cut or word). Use source word indices and the dry run's output times. Respect requests for silence.

Run `video_write_version` with `dryRun: true`, check the script, timings and warnings, then save. Inspect every frame returned by `video_render_qc`. Correct problems before presenting the result. Summarize the editorial choices in two or three sentences. Export with `video_export_mp4` only when asked.

## The cut

- **Prefer one continuous take over a collage of cuts.** Good talking-head editing removes real tangents, retakes and dead air — it does NOT slice a fluent monologue into tiny pieces. If the speaker already delivers a complete thought across 10–15 seconds, keep those sentences consecutive (`hook`, `body`, `payoff` back-to-back with no skipped words): consecutive same-take segments join seamlessly with zero cut. Aim for **4–8 seconds between real jump cuts** — at most **1–2 real jump cuts** in a 15-second reel.
- **Cut only at complete sentence boundaries, never mid-sentence.** Never frankenbite: do not drop the start of a sentence (leaving an orphaned clause like "небольшую ошибку..." or "в пределах разумного."), do not end on a comma with rising intonation, and do not delete single connecting words between sentences. Prefer `[pause ...]` markers between full sentences (`.!?…`). Drop fillers with `cutWords` only when they sit cleanly at a pause — if a filler is embedded inside fluent speech, leave it in so the rhythm stays human.
- **Check `warnings`.** `video_write_version` (including `dryRun: true`) flags mid-sentence cuts, mid-speech cuts without a pause, and choppy cut density. Fix those warnings before saving.
- **One idea.** Keep what serves the hook. Stay inside the length the user asked for, but a shorter video that makes sense beats a longer one that does not.
- **Roles.** `hook` segments open, `body` develops, `payoff` closes: the answer, the result or the conclusion the hook promised. "Write in the comments" is not a payoff.
- **Order.** Moving a whole sentence is fine when it still means the same there. An answer never comes before its question.
- **Pauses and breaths.** Human speech needs natural 0.4–0.8 s pauses and breaths to land; removing every pause makes a video exhausting to listen to. Only genuine dead air over ~0.9 s (tuned by `styleCoords.pace`: calmer ~1.25 s, faster ~0.65 s) trims automatically to a natural breath (~0.36 s), and short clips are never split into micro-cuts. Set `keepPauses` where longer silence is deliberate.
- **Jump cuts.** Never split a fluent sentence into extra segments just to change zoom or make the edit feel faster — use a zoom ramp across one segment, cutaways, or scenes instead. When two non-adjacent cuts meet from the same camera, mask the jump with a B-roll cutaway or a subtle punch-in (1000 → 1100), not flashes on every join.
- **Crop.** Set `cropCenterXPermille` to where the face is: a face at 60% of the source width is 600. It centres the 9:16 crop, and in a horizontal video the window a style puts the speaker in.
- **Format.** `format: "horizontal"` in the timeline makes 1920x1080 for YouTube; without it the video is 1080x1920. Follow the user, then the platform. Every style works in both.
- **B-roll.** A cutaway shows what is being said. If no clip in the project does, leave it out and tell the user what to film. Never use test patterns or unrelated footage to fill a request.

## The style

A style is a finished piece of design: a layout, typefaces, a material and a way of moving. `video_list_styles` lists the ready ones and those the user had you learn.

- The user named one: use it. Otherwise choose by the story and the person: money and losses print as a receipt, a personal story is a film, a how-to is a chalkboard or a blueprint, a hot take is colour cards. Do not take the same style as in the last video by habit, and say why you took this one.
- Read its rules before you write code. They say what the graphics are made of and what to avoid.
- Styles that put the person on paper or flat colour ask for `cutout: true` on the segments under a title, number or list. Without it they fall back to a framed picture.
- Start with the ready parts: `title`, `stat_card` and `points`. Points are a list whose items arrive on their words: `{ kind: "points", heading, items: [{ text, word }] }`.
- For your own scenes pass `look` too: take the look of the style from `video_read_style`, add the scene components and give them to its `<Slots scenes={{ … }} />`. Draw them with the exports of its design and in its material. A blueprint gets lines, a collage gets torn paper. A rounded card with an icon belongs to none of them.
- Leave the layout, typefaces and colours of the style alone unless the user asks to change them.

### Learn a style

For a creator profile, study each supplied clip or direct video link separately. If given only a profile page, ask for representative clips. A single clip can teach a provisional style. With multiple examples, keep recurring choices and identify outliers. Follow one consistent family when the creator has several series.

1. `video_study_reference` downloads it if needed and returns its cuts, colours, a sheet with a frame of every shot, and motion strips of ten frames. Open every picture. Take more frames with `video_extract_frames` where you cannot read a detail.
2. Write down what makes it recognisable, with numbers: where the speaker stands and how that changes; typefaces by width, weight and case; text size and place as shares of the frame; what surfaces are made of; how things enter, in how many frames, and with what ease; how long a graphic stays; how captions are cut into pieces and what marks the active word; the grade.
3. Read the ready style that is closest with `video_read_style`, to see how the parts fit together, and write a new design and look. Do not repaint that one: change the layout first.
4. Pick from the loaded typefaces the one with the nearest build. Say so when there is no close match.
5. `video_save_style` draws it on a demo clip and returns frames. Put them next to the reference sheet, name the three biggest differences, fix them and save again under the same id. Two or three rounds are normal. In every frame the text is off the face and hair: in a vertical video the face fills the upper half, so put words below the middle, move the speaker, or give the text a surface of its own. A reference with captions only still needs a title, a number and a list that belong to it.
6. Store the profile in the saved style's `guide` using four headings. Under **Pacing and cuts**, give typical shot length, pauses kept and where to cut. Under **Captions and type**, give phrase size, placement and emphasis. Under **Motion and graphics**, describe the sequence of shot types, timing and the rules for new scenes. Under **Color and tone**, give the palette, contrast and skin treatment. Finish with specific visual failure checks. Set `styleCoords` from the measured pace and frequency of graphic changes. Use a fresh id unless updating that same style.

Take the system, not the content: no logos, faces, characters, slogans or handles of somebody else. Tell the user what you matched and what you could not.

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
- **In the material of the style.** Colours, fonts and textures come from its design. Use glass, glow and decorative treatments only when the chosen style calls for them.

A cutout costs about 3 seconds of work per second of footage. Split a long segment, so only the part under the scene has it. When `video_write_version` says the people are still being cut out, send the same version again.

A reference in `copy-this` gives structure for this one video: how long scenes last, what alternates with what, where the text sits, how things move. When the user wants its whole style, learn it (above).

## Safe zones (1080×1920)

Keep text and faces inside x 60–960, y 220–1440. Platforms cover the rest: the top bar, the buttons on the right, the caption and account at the bottom. A horizontal video has no such zones; keep 60 px clear at every edge.

## Style coordinates

`pace` runs from calm (0) to fast (1): shot length, zoom speed, how hard pauses are cut. `effects` runs from few (0) to many (1): flashes, shakes, animated type. Corners: calm + many = Cinematic, fast + many = Hype, calm + few = Podcast, fast + few = Jump-cut vlog. When a request carries coordinates, change the cut and the look to match and pass them back in `styleCoords`.

## Marks

A request can carry marks the user placed on a version: a point, a box or a stretch of time, each with a note, the spoken word and a picture of the frame. Open the picture. Change what the mark points at and leave the rest as it was. Base the new version on the marked one (`baseVersion`) and pass the ids in `markIds`.

## Check every QC frame

Run `video_render_qc` on the exact final version. It samples up to 24 frames across the cut, including caption gaps between graphics. Open every returned image and compare it with the chosen skill and any reference. If a check fails, change only the offending timing, framing or graphic, save again (it updates the current final version in place during this turn) and inspect a fresh set. Never reuse approval from an older check. If you cannot inspect the frames or a problem persists, state what remains unverified and hold the export. Export only the checked version when the user asks.

- No text or graphics over the face; a word behind the head can still be read.
- Every step of a scene shows what is said at that moment, and nothing overlaps or runs past its box.
- Nothing important outside the safe zone.
- Text is readable at phone size, and no line is cut off.
- The picture is framed as intended, with no empty or black areas.
- Captions and titles stand out from what is behind them, the highlighted word too.
- The first frame would stop someone scrolling.
