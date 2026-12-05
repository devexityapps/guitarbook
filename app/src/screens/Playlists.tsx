// Playlists (specs/playlists.md): the Library's Playlists view (§3.2) and the playlist screen (§3.3).
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { cleanPlaylistName, matchesQuery, playlistSongs, relativeDays, sortPlaylists, sortSongs } from '@shared'
import {
  addToPlaylist, createPlaylist, deletePlaylist, removeFromPlaylist, renamePlaylist, reorderPlaylist, usePlaylists, useSettings, useSongs, useUid,
  type PlaylistDoc, type SongDoc,
} from '../data'
import { keyText } from '../format'
import { navigate } from '../router'
import { Field, IconBack, IconDots, IconPlus, IconSearch, InlineText, Sheet } from '../ui'
import { Row } from './Library'

/** How many of the playlist's songs are in the library (ids of deleted songs don't count, §2). */
const songCount = (p: PlaylistDoc, songs: SongDoc[] | null) => (songs ? playlistSongs(p.songIds, songs).length : p.songIds.length)
const songsText = (n: number) => `${n} ${n === 1 ? 'song' : 'songs'}`

/** Asks for a name, creates the playlist and opens it (§3.2). */
function NewPlaylistSheet({ onClose }: { onClose: () => void }) {
  const uid = useUid()
  const [name, setName] = useState('')
  const clean = cleanPlaylistName(name)
  const create = (e: FormEvent) => {
    e.preventDefault()
    if (!clean) return
    const id = createPlaylist(uid, clean)
    navigate(`/playlist/${id}`)
  }
  return (
    <Sheet title="New playlist" onClose={onClose}>
      <form className="stack" onSubmit={create}>
        <Field label="Name">
          <input className="input" value={name} autoFocus maxLength={120} placeholder="e.g. Friday jam" onChange={(e) => setName(e.target.value)} />
        </Field>
        <div className="row sheet-actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn primary" disabled={!clean}>Create</button>
        </div>
      </form>
    </Sheet>
  )
}

// ---- §3.2 Playlists list (#/playlists) -------------------------------------------

export function PlaylistsList() {
  const playlists = usePlaylists()
  const songs = useSongs()
  const [creating, setCreating] = useState(false)
  const sorted = useMemo(() => sortPlaylists(playlists ?? []), [playlists])
  const now = new Date()

  return (
    <>
      {playlists === null ? (
        <p className="muted pad">Loading…</p>
      ) : sorted.length === 0 ? (
        <div className="empty">
          <p className="muted">No playlists yet.</p>
          <button type="button" className="btn primary" onClick={() => setCreating(true)}>New playlist</button>
        </div>
      ) : (
        <ul className="list playlist-list">
          {sorted.map((p) => {
            const rel = p.updatedAt ? relativeDays(p.updatedAt.toDate(), now) : null
            return (
              <li key={p.id}>
                <a className="row-link" href={`#/playlist/${p.id}`}>
                  <div className="row-main">
                    <div className="row-title">{p.name}</div>
                    <div className="row-sub">{songsText(songCount(p, songs))}</div>
                  </div>
                  {rel && (
                    <div className="row-since">
                      <div className="since-big">{rel}</div>
                      <div className="since-small">{rel === 'Today' ? 'updated' : 'since updated'}</div>
                    </div>
                  )}
                </a>
              </li>
            )
          })}
        </ul>
      )}
      <button type="button" className="fab" aria-label="New playlist" aria-haspopup="dialog" onClick={() => setCreating(true)}><IconPlus /></button>
      {creating && <NewPlaylistSheet onClose={() => setCreating(false)} />}
    </>
  )
}

// ---- §3.3 Playlist screen (#/playlist/<id>) ----------------------------------------

export function PlaylistScreen({ id }: { id: string }) {
  const uid = useUid()
  const playlists = usePlaylists()
  const songs = useSongs()
  const playlist = playlists?.find((p) => p.id === id)
  const { staleDays, showThumbnails } = useSettings()
  const [menuOpen, setMenuOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [picking, setPicking] = useState(false)

  useEffect(() => {
    if (!menuOpen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menuOpen])

  const back = <a className="icon-btn" href="#/playlists" aria-label="Back to playlists"><IconBack /></a>
  if (!playlist) {
    return (
      <main className="screen">
        <header className="topbar"><div className="topbar-side">{back}</div></header>
        <p className="muted pad">{playlists === null ? 'Loading…' : "That playlist isn't there (it may have been deleted)."}</p>
      </main>
    )
  }

  const remove = () => {
    setMenuOpen(false)
    if (!window.confirm(`Delete ${playlist.name}? The songs stay in your library.`)) return
    deletePlaylist(uid, playlist.id)
    navigate('/playlists', true)
  }
  // The songs in order, skipping any no longer in the library (§2).
  const shown = playlistSongs(playlist.songIds, songs ?? [])
  const count = songCount(playlist, songs)
  const now = new Date()
  /** ↑ / ↓ in Edit mode: saves the whole new order at once, without missing songs. */
  const move = (i: number, dir: -1 | 1) => {
    const ids = shown.map((s) => s.id)
    const j = i + dir
    if (j < 0 || j >= ids.length) return
    ;[ids[i], ids[j]] = [ids[j]!, ids[i]!]
    reorderPlaylist(uid, playlist, ids)
  }
  const addSongs = (
    <button type="button" className="btn small-btn" onClick={() => { setEditing(false); setPicking(true) }}>+ Add songs</button>
  )

  return (
    <main className="screen">
      <header className="topbar">
        <div className="topbar-side">{back}</div>
        <div className="topbar-side end">
          <button type="button" className="icon-btn" aria-label="Playlist options" aria-haspopup="menu" aria-expanded={menuOpen} aria-controls="playlist-menu" onClick={() => setMenuOpen((o) => !o)}>
            <IconDots />
          </button>
        </div>
        {menuOpen && (
          <>
            <div className="menu-backdrop" onClick={() => setMenuOpen(false)} />
            <div className="top-menu" id="playlist-menu" role="menu" aria-label="Playlist options">
              <button type="button" role="menuitem" className="danger-text" onClick={remove}>Delete playlist</button>
            </div>
          </>
        )}
      </header>
      <div className="pad">
        <h1 className="song-title">
          <InlineText label="Playlist name" value={playlist.name} required onSave={(name) => renamePlaylist(uid, playlist, name, songs)} />
        </h1>
        <p className="muted small last-opened">{songsText(count)}</p>
        {songs !== null && shown.length === 0 && (
          <div className="playlist-empty">
            <p className="muted">No songs yet.</p>
            {addSongs}
          </div>
        )}
      </div>
      {songs === null ? (
        <p className="muted pad">Loading…</p>
      ) : shown.length > 0 && (
        <>
          <div className="playlist-tools">
            {editing ? (
              <button type="button" className="btn small-btn primary" onClick={() => setEditing(false)}>Done</button>
            ) : (
              <>
                <button type="button" className="btn small-btn" onClick={() => setEditing(true)}>Edit</button>
                {addSongs}
              </>
            )}
          </div>
          <ul className={`list${editing ? ' editing' : ''}`}>
            {shown.map((s, i) => (
              <Row
                key={s.id}
                song={s}
                showThumb={showThumbnails && !editing}
                staleDays={staleDays}
                now={now}
                position={i + 1}
                edit={editing ? { first: i === 0, last: i === shown.length - 1, onUp: () => move(i, -1), onDown: () => move(i, 1), onRemove: () => removeFromPlaylist(uid, playlist, s.id, songs) } : undefined}
              />
            ))}
          </ul>
        </>
      )}
      {picking && songs && (
        <SongPickerSheet
          songs={songs}
          inPlaylist={new Set(playlist.songIds)}
          onClose={() => setPicking(false)}
          onAdd={(ids) => { addToPlaylist(uid, playlist, ids, songs); setPicking(false) }}
        />
      )}
    </main>
  )
}

// ---- §3.4 Song picker ------------------------------------------------------------

/**
 * The library A–Z with a search box (Library search matching) and a checkbox per song. Songs already in the playlist
 * are checked and disabled ("In playlist"). Picked songs are added in the order they were picked.
 */
function SongPickerSheet({ songs, inPlaylist, onClose, onAdd }: {
  songs: SongDoc[]
  inPlaylist: Set<string>
  onClose: () => void
  onAdd: (ids: string[]) => void
}) {
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const list = useMemo(() => sortSongs(songs, 'az').filter((s) => matchesQuery(s, query)), [songs, query])
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))

  return (
    <Sheet title="Add songs" onClose={onClose}>
      <label className="search">
        <IconSearch />
        <input type="search" aria-label="Search songs, artists, tags" placeholder="Search songs, artists, tags" value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>
      {list.length === 0 ? (
        <p className="muted">{query.trim() ? 'No songs match.' : 'Your library is empty.'}</p>
      ) : (
        <ul className="pick-list">
          {list.map((s) => {
            const already = inPlaylist.has(s.id)
            const sub = [s.artist, keyText(s.keyRoot, s.keyMode)].filter(Boolean).join(' · ')
            return (
              <li key={s.id}>
                <label className={`pick-row${already ? ' disabled' : ''}`}>
                  <input type="checkbox" className="checkbox" checked={already || picked.includes(s.id)} disabled={already} onChange={() => toggle(s.id)} />
                  <span className="pick-main">
                    <span className="pick-title">{s.title}</span>
                    {sub && <span className="muted small">{sub}</span>}
                  </span>
                  {already && <span className="muted small pick-note">In playlist</span>}
                </label>
              </li>
            )
          })}
        </ul>
      )}
      <div className="row sheet-actions">
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button type="button" className="btn primary" disabled={picked.length === 0} onClick={() => onAdd(picked)}>
          Add {picked.length} {picked.length === 1 ? 'song' : 'songs'}
        </button>
      </div>
    </Sheet>
  )
}

// ---- §3.5 Song detail: Playlists section -------------------------------------------

/** Playlists by name, for Song detail's chips and checklist. */
const byName = (a: PlaylistDoc, b: PlaylistDoc) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true })

/**
 * Song detail's Playlists section (§3.5): a chip per playlist the song is in, with Edit at the right of the heading;
 * with none, just a dashed "+ playlist" button. Both open the checklist.
 */
export function SongPlaylists({ song }: { song: SongDoc }) {
  const playlists = usePlaylists()
  const [open, setOpen] = useState(false)
  if (playlists === null) return null
  const mine = playlists.filter((p) => p.songIds.includes(song.id)).sort(byName)
  return (
    <>
      {mine.length === 0 ? (
        <button type="button" className="add-field" aria-haspopup="dialog" onClick={() => setOpen(true)}>+ playlist</button>
      ) : (
        <>
          <div className="section-row">
            <h2 className="section">Playlists</h2>
            <button type="button" className="add-link" aria-haspopup="dialog" onClick={() => setOpen(true)}>Edit</button>
          </div>
          <div className="chips">
            {mine.map((p) => <a key={p.id} className="chip tag chip-link" href={`#/playlist/${p.id}`}>{p.name}</a>)}
          </div>
        </>
      )}
      {open && <PlaylistChecklist song={song} playlists={playlists} onClose={() => setOpen(false)} />}
    </>
  )
}

/** Every playlist with a checkbox: ticking appends the song, unticking removes it, both saved at once. */
function PlaylistChecklist({ song, playlists, onClose }: { song: SongDoc; playlists: PlaylistDoc[]; onClose: () => void }) {
  const uid = useUid()
  const songs = useSongs()
  const [naming, setNaming] = useState(false)
  const [name, setName] = useState('')
  const clean = cleanPlaylistName(name)
  const sorted = [...playlists].sort(byName)

  const create = (e: FormEvent) => {
    e.preventDefault()
    if (!clean) return
    createPlaylist(uid, clean, [song.id])
    setName('')
    setNaming(false)
  }

  return (
    <Sheet title={`Playlists for ${song.title}`} onClose={onClose}>
      {sorted.length > 0 && (
        <ul className="pick-list">
          {sorted.map((p) => {
            const on = p.songIds.includes(song.id)
            return (
              <li key={p.id}>
                <label className="pick-row">
                  <input
                    type="checkbox"
                    className="checkbox"
                    checked={on}
                    onChange={() => (on ? removeFromPlaylist(uid, p, song.id, songs) : addToPlaylist(uid, p, [song.id], songs))}
                  />
                  <span className="pick-main">
                    <span className="pick-title">{p.name}</span>
                    <span className="muted small">{songsText(songCount(p, songs))}</span>
                  </span>
                </label>
              </li>
            )
          })}
        </ul>
      )}
      {naming ? (
        <form className="stack" onSubmit={create}>
          <Field label="New playlist">
            <input className="input" value={name} autoFocus maxLength={120} placeholder="e.g. Friday jam" onChange={(e) => setName(e.target.value)} />
          </Field>
          <div className="row">
            <button type="button" className="btn" onClick={() => { setNaming(false); setName('') }}>Cancel</button>
            <button type="submit" className="btn primary" disabled={!clean}>Create</button>
          </div>
        </form>
      ) : (
        <button type="button" className="add-link new-playlist" onClick={() => setNaming(true)}><IconPlus /> New playlist…</button>
      )}
      <button type="button" className="btn ghost" onClick={onClose}>Done</button>
    </Sheet>
  )
}
