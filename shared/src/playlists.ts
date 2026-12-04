import type { TimeLike } from './query.ts'

// Playlists (specs/playlists.md). Pure helpers; the app does the reads and writes.

/** A playlist's songs in order, skipping ids that aren't in the library (§2 "Missing songs"). */
export function playlistSongs<S extends { id: string }>(songIds: string[], songs: S[]): S[] {
  const byId = new Map(songs.map((s) => [s.id, s]))
  return songIds.flatMap((id) => byId.get(id) ?? [])
}

/** The ids to write back: the same order, without ids no longer in the library, and without repeats. */
export function liveSongIds(songIds: string[], songs: { id: string }[]): string[] {
  const have = new Set(songs.map((s) => s.id))
  return [...new Set(songIds)].filter((id) => have.has(id))
}

/** The Playlists list order (§3.2): most recently updated first, then by name. */
export function sortPlaylists<P extends { name: string; updatedAt: TimeLike | null }>(playlists: P[]): P[] {
  return [...playlists].sort(
    (a, b) => (b.updatedAt?.toMillis() ?? 0) - (a.updatedAt?.toMillis() ?? 0) || a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }),
  )
}

/** A playlist name as saved: trimmed, runs of spaces made one (like a song title). Empty means "don't save". */
export const cleanPlaylistName = (name: string) => name.replace(/\s+/g, ' ').trim()
