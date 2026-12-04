# Guitarbook — Playlists Spec

Adds ordered playlists to the app. Read `../SPEC.md` first; this file only covers what's new. Section references like "SPEC §4.2" point there.

---

## 1. Goal

Ordered lists of songs, like playlists in Spotify: a jam setlist, a warm-up routine, the parts of a lesson course in order. A song can be in any number of playlists.

**Tags and playlists have different jobs:**
- **Tags** describe what a song *is* (style, technique). They have no order.
- **Playlists** describe what you're *doing* with songs. They have an order.

### In scope
- Create, rename and delete playlists.
- Add songs to a playlist, remove them, reorder them.
- A Songs | Playlists switch on the Library screen.
- A Playlists section on Song detail.
- Playlists included in the JSON export.

### Out of scope (in BACKLOG.md)
- Practice-through mode (stepping through a playlist).
- Touch drag-to-reorder. v1 uses up/down arrows.
- Playlists in the extension.
- Importing bookmark folders as playlists.
- Sharing playlists.

---

## 2. Data model

New collection, covered by the existing security rule (`users/{uid}/{document=**}`):

```
users/{uid}/playlists/{playlistId}
  name: string            // required, trimmed, not empty
  songIds: string[]       // ordered; no duplicates
  createdAt: Timestamp
  updatedAt: Timestamp
```

- **Types:** add `Playlist<T>` to `shared/src/model.ts`, next to `Song<T>`.
- **Nothing changes on song documents.** "Which playlists is this song in" is worked out in memory from the loaded playlists.
- **Loading:** a live listener on the whole `playlists` collection, alongside the songs listener. Expected size is tens of docs.
- **Writes:**
  - **Add songs:** `arrayUnion(...ids)`. It appends to the end and skips IDs already present.
  - **Remove one song:** `arrayRemove(id)`.
  - **Reorder:** write the whole `songIds` array.
  - **Every write sets `updatedAt`.**
- **Missing songs:** if `songIds` has an ID that isn't in the library (e.g. deleted on another device), skip it when showing the playlist. Drop it from the array the next time that playlist is written.
- **Deleting a song** (SPEC §4.5) also removes its ID from every playlist that contains it, in the same batch as the song delete.
- **Deleting a playlist** never deletes songs.
- **Export** (SPEC §4.7): becomes `{ settings, songs, playlists, events }`.

---

## 3. Screens

Same theme, components and row design as the rest of the app.

### 3.1 Library: Songs | Playlists switch
- **Placement:** a two-option segmented control directly under the Library header: **Songs** | **Playlists**.
- **Songs:** today's Library, unchanged. Route `#/`; keep it, since the extension links to it.
- **Playlists:** route `#/playlists`.
- **Header icons:**
  - The search and filters icons apply to Songs only, and are hidden on Playlists.
  - The gear stays on both views.
- **Remembering the view:** the chosen view is kept like the Library's filters (sessionStorage), so coming back from a playlist returns to Playlists.

### 3.2 Playlists list (`#/playlists`)
- **One row per playlist:** name; "N songs"; right column "Updated X ago".
- **Sort:** most recently updated first. No sort picker.
- **Navigation:** tapping a row opens the playlist.
- **Floating "+" button:** creates a playlist.
  - It asks for a name in a small dialog with Create and Cancel.
  - Create opens the new, empty playlist.
- **Empty state:** "No playlists yet." plus a "New playlist" button.

### 3.3 Playlist screen (`#/playlist/<id>`)
- **Back link:** goes to the Playlists list.
- **Header:**
  - The name is edited in place like a song title (SPEC §4.5): tap to edit, saves on leaving the field, Escape restores it, empty isn't saved.
  - Below the name: "N songs".
  - A ⋯ menu at the right with **Delete playlist** (confirm: "Delete *name*? The songs stay in your library.").
- **Song rows:**
  - The same row component as the Library: thumbnail, title, artist · key, status pill, sites, last opened with the staleness rule.
  - Plus the position number (1, 2, 3…) in muted text at the far left.
  - Tapping a row opens Song detail.
  - Song detail's Back still goes to the Library (SPEC §4.3), so this needs no change.
- **"+ Add songs"** button above the list, on the right:
  - Opens the song picker (§3.4).
  - Picked songs are appended to the end, in the order they were picked.
- **Edit mode:** an **Edit** button next to "+ Add songs". In Edit mode:
  - Each row shows **↑** and **↓** buttons (44 px touch targets) and a remove **×**. Remove needs no confirm; it only takes the song out of the playlist.
  - ↑ on the first row and ↓ on the last are disabled.
  - Every move saves immediately.
  - Row taps don't open songs.
  - **Done** leaves Edit mode.
- **Empty playlist:** "No songs yet." plus "+ Add songs".

### 3.4 Song picker (sheet)
- **Opens over the playlist** with a search box (same matching as Library search, SPEC §4.2) and the library list in compact rows (title, artist · key) with checkboxes.
- **Already in this playlist:** shown checked and disabled, labeled "In playlist".
- **Footer:** "Add N songs" (disabled at 0) and Cancel.

### 3.5 Song detail: Playlists section
- **Placement:** new section after Resources and before Delete song. Order: Tags, Key, Notes, Resources, **Playlists**, Delete song.
- **With playlists:** a "Playlists" heading and one chip per playlist the song is in (playlist name). Tapping a chip opens that playlist. An **Edit** link at the right of the heading opens the checklist (below).
- **Without:** no heading, just a dashed **"+ playlist"** button, like the other empty sections (SPEC §4.3).
- **Checklist sheet:** every playlist with a checkbox (checked = song is in it), then **New playlist…** at the bottom.
  - **Ticking** appends the song to the end of that playlist.
  - **Unticking** removes it.
  - **Both save at once.**
  - **New playlist…** asks for a name, creates the playlist with this song in it, and ticks it.

---

## 4. Build order

Stop after each step for the user to check.

1. **Data + Playlists list.** `Playlist` type in `shared/`, the listener, the Songs | Playlists switch, the list screen, and create / rename / delete.
   - **Check:**
     - create two playlists on the phone; they appear on desktop
     - rename one; delete one with confirm
     - the extension's "Open library" still lands on Songs
2. **Playlist screen + song picker + Edit mode.**
   - **Check:**
     - add songs from the picker; songs already in the playlist can't be added twice
     - reorder with ↑/↓ and remove with ×; the order holds after a reload and on the other device
     - a song deleted from the library disappears from the playlist
3. **Song detail Playlists section + export.**
   - **Check:**
     - add a song to a playlist from Song detail and remove it again
     - "New playlist…" creates the playlist with the song in it
     - the JSON export contains `playlists`

---

## 5. Open decisions (ask the user)
- None. Ask if anything here conflicts with how the app was built since SPEC.md was last updated.
