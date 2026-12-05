import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import {
  Timestamp, arrayRemove, arrayUnion, collection, deleteDoc, doc, getDocs, increment, onSnapshot, query, setDoc, updateDoc, where, writeBatch,
} from 'firebase/firestore'
import { DEFAULT_SETTINGS, cleanPlaylistName, deriveFields, derivedFieldsStale, liveSongIds, type Playlist, type Settings, type Song, type Source } from '@shared'
import { db } from './firebase'

export type SongDoc = Song<Timestamp> & { id: string }
export type SourceDoc = Source<Timestamp>
export type PlaylistDoc = Playlist<Timestamp> & { id: string }

const SongsContext = createContext<SongDoc[] | null>(null)
const UidContext = createContext<string>('')
const SettingsContext = createContext<Settings>(DEFAULT_SETTINGS)
const PlaylistsContext = createContext<PlaylistDoc[] | null>(null)

/** Derived fields (SPEC §3) the app computes itself; callers never pass them. */
type Derived = 'sourceKeys' | 'matchKey'

export function DataProvider({ uid, children }: { uid: string; children: ReactNode }) {
  const [songs, setSongs] = useState<SongDoc[] | null>(null)
  useEffect(
    () =>
      onSnapshot(
        collection(db, 'users', uid, 'songs'),
        (snap) => {
          const list = snap.docs.map((d) => ({ ...(d.data() as Song<Timestamp>), id: d.id }))
          setSongs(list)
          repairDerived(uid, list)
        },
        (err) => console.error('songs listener', err),
      ),
    [uid],
  )
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  useEffect(
    () =>
      onSnapshot(
        doc(db, 'users', uid),
        (snap) => setSettings({ ...DEFAULT_SETTINGS, ...(snap.data()?.settings as Partial<Settings> | undefined) }),
        (err) => console.error('settings listener', err),
      ),
    [uid],
  )
  // Playlists (specs/playlists.md §2): a live listener on the whole collection, alongside the songs.
  const [playlists, setPlaylists] = useState<PlaylistDoc[] | null>(null)
  useEffect(
    () =>
      onSnapshot(
        collection(db, 'users', uid, 'playlists'),
        (snap) => setPlaylists(snap.docs.map((d) => ({ ...(d.data() as Playlist<Timestamp>), id: d.id }))),
        (err) => console.error('playlists listener', err),
      ),
    [uid],
  )
  return (
    <UidContext.Provider value={uid}>
      <SettingsContext.Provider value={settings}>
        <SongsContext.Provider value={songs}>
          <PlaylistsContext.Provider value={playlists}>{children}</PlaylistsContext.Provider>
        </SongsContext.Provider>
      </SettingsContext.Provider>
    </UidContext.Provider>
  )
}

/** null until the first snapshot (from cache or server) has arrived. */
export const useSongs = () => useContext(SongsContext)
export const useUid = () => useContext(UidContext)
/** The user's settings, with defaults until (or unless) they have saved any. */
export const useSettings = () => useContext(SettingsContext)
/** Every playlist, unsorted; null until the first snapshot has arrived. */
export const usePlaylists = () => useContext(PlaylistsContext)

export function newSongRef(uid: string) {
  return doc(collection(db, 'users', uid, 'songs'))
}

export const newSourceId = () => crypto.randomUUID()

const fail = (what: string) => (err: unknown) => {
  console.error(what, err)
  window.alert(`Couldn't ${what}: ${err instanceof Error ? err.message : String(err)}`)
}

// Writes are fired, not awaited: with the offline cache they resolve only once the server acknowledges,
// and the local listener updates immediately either way.

export function createSong(uid: string, id: string, data: Omit<Song<Timestamp>, 'createdAt' | 'updatedAt' | 'lastOpenedAt' | 'openCount' | Derived>) {
  const now = Timestamp.now()
  void setDoc(doc(db, 'users', uid, 'songs', id), { ...data, ...deriveFields(data), createdAt: now, updatedAt: now, lastOpenedAt: null, openCount: 0 }).catch(fail('save the song'))
}

/** Applies a patch to a song and re-derives sourceKeys and matchKey from the result (SPEC §3). */
export function patchSong(uid: string, song: SongDoc, patch: Partial<Omit<Song<Timestamp>, Derived>>) {
  const next = { ...song, ...patch }
  void updateDoc(doc(db, 'users', uid, 'songs', song.id), { ...patch, ...deriveFields(next), updatedAt: Timestamp.now() }).catch(fail('save the song'))
}

/** Latest lastOpenedAt across sources, or null. */
export function latestOpened(sources: SourceDoc[]): Timestamp | null {
  let best: Timestamp | null = null
  for (const s of sources) if (s.lastOpenedAt && (!best || s.lastOpenedAt.toMillis() > best.toMillis())) best = s.lastOpenedAt
  return best
}

export function setSources(uid: string, song: SongDoc, sources: SourceDoc[], extra: Partial<Omit<Song<Timestamp>, Derived>> = {}) {
  patchSong(uid, song, { ...extra, sources, lastOpenedAt: latestOpened(sources) })
}

/**
 * SPEC §6: log an open. Called from the link's click handler, which must not preventDefault or await.
 * Adds an events doc and updates the song (lastOpenedAt, openCount, the source's lastOpenedAt); updatedAt is left alone.
 */
export function recordOpen(uid: string, song: SongDoc, sourceId: string) {
  const now = Timestamp.now()
  const sources = song.sources.map((s) => (s.id === sourceId ? { ...s, lastOpenedAt: now } : s))
  const batch = writeBatch(db)
  batch.set(doc(collection(db, 'users', uid, 'events')), { songId: song.id, sourceId, action: 'open', at: now })
  batch.update(doc(db, 'users', uid, 'songs', song.id), { sources, lastOpenedAt: now, openCount: increment(1) })
  void batch.commit().catch((err) => console.error('record open', err))
}

const repairing = new Set<string>()

/** On library load, fix any song whose derived fields are missing or stale. Doesn't touch updatedAt. */
function repairDerived(uid: string, songs: SongDoc[]) {
  for (const s of songs) if (!derivedFieldsStale(s)) repairing.delete(s.id) // fixed: allow repairing again if it goes stale later
  const stale = songs.filter((s) => derivedFieldsStale(s) && !repairing.has(s.id))
  for (let i = 0; i < stale.length; i += 450) {
    const batch = writeBatch(db)
    for (const s of stale.slice(i, i + 450)) {
      repairing.add(s.id)
      batch.update(doc(db, 'users', uid, 'songs', s.id), deriveFields(s))
    }
    void batch.commit().catch((err) => {
      stale.slice(i, i + 450).forEach((s) => repairing.delete(s.id))
      console.error('repair derived fields', err)
    })
  }
}

/**
 * Deletes the song and its events. Events are found by songId (single-field query, no index needed). The song also
 * leaves every playlist it was in, in the same batch as the song itself (specs/playlists.md §2).
 */
export async function deleteSong(uid: string, id: string, playlists: PlaylistDoc[] = []) {
  const events = await getDocs(query(collection(db, 'users', uid, 'events'), where('songId', '==', id)))
  const refs = [doc(db, 'users', uid, 'songs', id), ...events.docs.map((d) => d.ref)]
  const inPlaylists = playlists.filter((p) => p.songIds.includes(id))
  for (let i = 0; i < refs.length; i += 450) {
    const batch = writeBatch(db)
    refs.slice(i, i + 450).forEach((r) => batch.delete(r))
    if (i === 0) {
      const now = Timestamp.now()
      for (const p of inPlaylists) batch.update(doc(db, 'users', uid, 'playlists', p.id), { songIds: arrayRemove(id), updatedAt: now })
    }
    void batch.commit().catch(fail('delete the song'))
  }
}

/** SPEC §4.7: one setting, saved to users/{uid}.settings so it applies on every device. */
export function saveSetting<K extends keyof Settings>(uid: string, key: K, value: Settings[K]) {
  void setDoc(doc(db, 'users', uid), { settings: { [key]: value } }, { merge: true }).catch(fail('save the setting'))
}

/**
 * SPEC §4.7 export: { settings, songs, playlists, events } (playlists: specs/playlists.md §2) for this user, Timestamps as ISO strings so the file is plain JSON.
 * Songs come from the live list already loaded; events are read once (from the server when online, else the cache).
 */
export async function exportData(uid: string, settings: Settings, songs: SongDoc[], playlists: PlaylistDoc[]): Promise<string> {
  const events = (await getDocs(collection(db, 'users', uid, 'events'))).docs.map((d) => ({ id: d.id, ...d.data() }))
  const plain = (v: unknown): unknown => {
    if (v instanceof Timestamp) return v.toDate().toISOString()
    if (Array.isArray(v)) return v.map(plain)
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]))
    return v
  }
  return JSON.stringify({ exportedAt: new Date().toISOString(), settings, songs: plain(songs), playlists: plain(playlists), events: plain(events) }, null, 2)
}

// ---- playlists (specs/playlists.md §2) ------------------------------------------

/** Creates a playlist (empty, or holding the songs given) and returns its id. The name must be non-empty after trimming. */
export function createPlaylist(uid: string, name: string, songIds: string[] = []): string {
  const ref = doc(collection(db, 'users', uid, 'playlists'))
  const now = Timestamp.now()
  const data: Playlist<Timestamp> = { name: cleanPlaylistName(name), songIds, createdAt: now, updatedAt: now }
  void setDoc(ref, data).catch(fail('create the playlist'))
  return ref.id
}

/**
 * Renames a playlist (an empty name isn't saved). Like every playlist write it also drops ids of songs no longer
 * in the library, once the library has loaded (§2 "Missing songs").
 */
export function renamePlaylist(uid: string, playlist: PlaylistDoc, name: string, songs: SongDoc[] | null) {
  const clean = cleanPlaylistName(name)
  if (!clean) return
  const patch: Partial<Playlist<Timestamp>> = { name: clean, updatedAt: Timestamp.now() }
  if (songs) {
    const ids = liveSongIds(playlist.songIds, songs)
    if (ids.length !== playlist.songIds.length) patch.songIds = ids
  }
  void updateDoc(playlistRef(uid, playlist.id), patch).catch(fail('rename the playlist'))
}

/** Deletes a playlist. Its songs stay in the library. */
export function deletePlaylist(uid: string, id: string) {
  void deleteDoc(doc(db, 'users', uid, 'playlists', id)).catch(fail('delete the playlist'))
}

/**
 * The ids to write when this playlist's list has ids of songs no longer in the library (§2 "Missing songs"), so the
 * write drops them; null when there are none, or before the library has loaded.
 */
function cleanedIds(playlist: PlaylistDoc, songs: SongDoc[] | null): string[] | null {
  if (!songs) return null
  const ids = liveSongIds(playlist.songIds, songs)
  return ids.length === playlist.songIds.length ? null : ids
}

const playlistRef = (uid: string, id: string) => doc(db, 'users', uid, 'playlists', id)

/** Appends songs to the end, in the order given, skipping any already in it (arrayUnion). */
export function addToPlaylist(uid: string, playlist: PlaylistDoc, ids: string[], songs: SongDoc[] | null) {
  if (ids.length === 0) return
  const cleaned = cleanedIds(playlist, songs)
  const songIds = cleaned ? [...new Set([...cleaned, ...ids])] : arrayUnion(...ids)
  void updateDoc(playlistRef(uid, playlist.id), { songIds, updatedAt: Timestamp.now() }).catch(fail('add to the playlist'))
}

/** Takes one song out of the playlist (arrayRemove). The song stays in the library. */
export function removeFromPlaylist(uid: string, playlist: PlaylistDoc, id: string, songs: SongDoc[] | null) {
  const cleaned = cleanedIds(playlist, songs)
  const songIds = cleaned ? cleaned.filter((x) => x !== id) : arrayRemove(id)
  void updateDoc(playlistRef(uid, playlist.id), { songIds, updatedAt: Timestamp.now() }).catch(fail('remove from the playlist'))
}

/** Saves a new order: the whole songIds array (the caller passes it without missing songs). */
export function reorderPlaylist(uid: string, playlist: PlaylistDoc, songIds: string[]) {
  void updateDoc(playlistRef(uid, playlist.id), { songIds, updatedAt: Timestamp.now() }).catch(fail('reorder the playlist'))
}
