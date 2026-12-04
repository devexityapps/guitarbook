# Guitarbook — Backlog

Ideas only. Nothing here is specified or approved for building.

**Claude Code: never build from this file unless I say so.** When an item is picked up, it gets its own spec in `specs/` first, and is then removed from here.

---

## App

- **Review scheduling.** "What should I practice today" for songs, using the open history in `events`. Time-boxed sessions rather than flashcard-style queues: song reviews take minutes, not seconds.
- **Practice through a playlist.** A Start button that steps through a playlist's songs in order (Next / Previous), showing each song's resources and logging opens.
- **Drag to reorder playlists.** Playlists v1 uses up/down arrows; add touch drag if the arrows get tedious.
- **Saved licks and loops.** Save a start/end range of a YouTube lesson as its own item, played in YouTube's official embedded player (loop and speed only; no pitch shifting, no paywall on playback).
- **Scale and chord display for a song's key.** Would share fretboard drawing code with flash-guitar.
- **Import bookmark folders as playlists** (keeping bookmark order), as an alternative to folder → tags.

## Extension

- **Add to playlist from the popup.**
- **"Saved" badge on the toolbar icon while browsing.** Needs the `tabs` permission or host access, which brings an install warning.
- **Log an open when you visit a saved page.** Same permission cost.
- **Chrome Web Store listing.**

## Drills (flash-guitar, separate app for now)

- **Pentatonic box drill:**
  - **Prompt:** string + note + major/minor + direction.
  - **Direction words:** "toward the body / toward the headstock", not up/down.
  - **Off-neck combos:** skip them or move up an octave; cap the highest fret.
  - **Answer:** ring the prompted root and highlight all roots.
- **Drill design ideas:**
  - play first, then reveal
  - time to answer; retire items once they're under ~2 s
  - "now the next box" prompts to connect neighboring boxes
  - optional backing drone with 30 s of improvising in the box
- **Keep theory code pure:** functions that return data, plus SVG drawing as a separate function, as ES modules. That makes a later move into this repo mechanical.
- **Join flash-guitar to this repo** only when one of these is true:
  - Guitarbook needs its code
  - it needs accounts or sync
  - the two apps should link
- **Drill → lick link:** find the box, then play a saved lick in it.

## Longer term

- **Community without outreach:**
  - public share links for playlists or lick collections, with "Add to my library"
  - teacher "practice packs"
- **Final product name:** check domain and Chrome Web Store availability before any public launch.
