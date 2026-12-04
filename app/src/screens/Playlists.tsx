// Playlists (specs/playlists.md): the Library's Playlists view (§3.2) and the playlist screen (§3.3).
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { cleanPlaylistName, playlistSongs, relativeDays, sortPlaylists } from '@shared'
import { createPlaylist, deletePlaylist, renamePlaylist, usePlaylists, useSongs, useUid, type PlaylistDoc, type SongDoc } from '../data'
import { navigate } from '../router'
import { Field, IconBack, IconDots, IconPlus, InlineText, Sheet } from '../ui'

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
  const [menuOpen, setMenuOpen] = useState(false)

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
  const count = songCount(playlist, songs)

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
        {count === 0 && <p className="muted playlist-empty">No songs yet.</p>}
      </div>
    </main>
  )
}
