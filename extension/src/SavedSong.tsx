// Popup state 6.2 (extension/SPEC.md): this page is already saved on a song.
import { useEffect, useRef, useState } from 'react'
import { SITE_NAMES, findSongByTitle, isChart, normalizeForMatch } from '@shared'
import { countOpens, deleteSong, listSongs, moveSource, patchSong, patchSongNow, recordOpen, removeSource, type SongDoc, type SongPatch } from './data'
import { openedText, timesText } from './format'
import { chartUrl, songUrl } from './config'
import { Footer, Header } from './layout'
import { Field } from './ui'
import { SongPicker } from './SongPicker'
import { NEW_SONG_STATUS } from './NewSong'

/** The link title as typed vs. as saved; null when nothing differs. Only the link's title is edited here. */
function diff(linkTitle: string, song: SongDoc, canonicalKey: string): SongPatch | null {
  const src = song.sources.find((s) => s.canonicalKey === canonicalKey)
  const t = linkTitle.trim()
  if (!src || t === (src.title ?? '')) return null
  return { sources: song.sources.map((s) => (s.id === src.id ? { ...s, title: t || null } : s)) }
}

type Save = 'idle' | 'saving' | 'saved' | { error: string }

export function SavedSong({ uid, initial, canonicalKey, email, onSignOut, onChanged }: {
  uid: string
  initial: SongDoc
  canonicalKey: string
  email: string | null
  onSignOut: () => void
  /** The link moved, or the link or song is gone: look this page up again. */
  onChanged: () => void
}) {
  const [song, setSong] = useState(initial)
  const songRef = useRef(initial)
  const src = song.sources.find((s) => s.canonicalKey === canonicalKey)
  const [linkTitle, setLinkTitle] = useState(src?.title ?? '')
  const linkTitleRef = useRef(linkTitle)
  const [save, setSave] = useState<Save>('idle')
  const [opens, setOpens] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const writing = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const now = new Date()

  // The song box (§6.2): every song for the picker; starts on this song.
  const [songs, setSongs] = useState<SongDoc[]>([])
  const [songText, setSongText] = useState(initial.title)
  const [chosen, setChosen] = useState<SongDoc | null>(initial)
  const [moving, setMoving] = useState(false)
  const newSongId = useRef(crypto.randomUUID())

  useEffect(() => {
    if (!src) return
    countOpens(uid, src.id).then(setOpens, () => setOpens(null))
  }, [uid, src?.id])
  useEffect(() => { listSongs(uid).then(setSongs, () => {}) }, [uid])

  const setLocal = (next: SongDoc) => { songRef.current = next; setSong(next) }

  /** Writes the link title if it differs, repeating if it changed meanwhile. */
  const flush = async () => {
    if (writing.current) return
    writing.current = true
    try {
      for (;;) {
        const patch = diff(linkTitleRef.current, songRef.current, canonicalKey)
        if (!patch) break
        setSave('saving')
        setLocal(await patchSong(uid, songRef.current, patch))
        setSave('saved')
      }
    } catch (err) {
      setSave({ error: err instanceof Error ? err.message : String(err) })
    } finally {
      writing.current = false
    }
  }

  const changeLinkTitle = (v: string) => {
    linkTitleRef.current = v
    setLinkTitle(v)
    setSave('idle')
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void flush(), 600)
  }

  // The popup closes as soon as the user clicks elsewhere: write pending edits right away.
  useEffect(() => {
    const flushNow = () => {
      clearTimeout(timer.current)
      const patch = diff(linkTitleRef.current, songRef.current, canonicalKey)
      if (patch) patchSongNow(uid, songRef.current, patch)
    }
    const onHide = () => { if (document.visibilityState === 'hidden') flushNow() }
    window.addEventListener('pagehide', flushNow)
    document.addEventListener('visibilitychange', onHide)
    return () => {
      window.removeEventListener('pagehide', flushNow)
      document.removeEventListener('visibilitychange', onHide)
    }
  }, [uid, canonicalKey])

  const opened = (sourceId: string) => {
    setLocal(recordOpen(uid, songRef.current, sourceId))
    if (sourceId === src?.id) setOpens((n) => (n === null ? n : n + 1))
  }

  const remove = async () => {
    if (!src) return
    const only = songRef.current.sources.length === 1
    const ok = window.confirm(only ? "That's the song's only link. Delete the song too? This can't be undone." : 'Remove this link from the song?')
    if (!ok) return
    setError(null)
    try {
      clearTimeout(timer.current)
      await flush()
      if (only) await deleteSong(uid, songRef.current.id)
      else await removeSource(uid, songRef.current, src.id)
      onChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  // Where the box points: the picked song; else this song while its title is typed; else a song with the typed
  // title; else (with text) a new song. Anything other than this song offers "Move link".
  const typed = songText.trim()
  const others = songs.filter((s) => s.id !== song.id)
  const target = chosen
    ?? (normalizeForMatch(typed) && normalizeForMatch(typed) === normalizeForMatch(song.title) ? song : findSongByTitle(others, typed, song.artist))
    ?? null
  const elsewhere = target ? target.id !== song.id : typed !== ''
  const pickerSongs = [song, ...others]

  const move = async () => {
    if (!src || !elsewhere) return
    const only = songRef.current.sources.length === 1
    const dropOld = only && window.confirm(`“${songRef.current.title}” has nothing else on it. Delete it after moving the link?`)
    setMoving(true)
    setError(null)
    try {
      clearTimeout(timer.current)
      await flush()
      await moveSource(
        uid,
        songRef.current,
        src.id,
        target ?? { id: newSongId.current, fields: { title: typed, artist: null, keyRoot: null, keyMode: null, tags: [], status: NEW_SONG_STATUS } },
        dropOld,
      )
      onChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setMoving(false)
    }
  }
  const resetSong = () => { setSongText(song.title); setChosen(song) }

  const rest = song.sources.filter((s) => s.id !== src?.id)
  const indicator =
    save === 'saving' ? <span className="save">Saving…</span>
    : save === 'saved' ? <span className="save ok">✓ Saved</span>
    : null

  return (
    <div className="popup">
      <Header right={indicator} />
      <main className="body">
        <div className="banner">
          <div className="banner-title">Saved in {song.title}</div>
          {src && (
            <div className="banner-sub">
              This link: {openedText(src.lastOpenedAt, now)}
              {opens !== null && src.lastOpenedAt ? ` · ${timesText(opens)}` : ''}
            </div>
          )}
        </div>

        {src && (
          <section className="section first">
            <h2 className="eyebrow">This link · {SITE_NAMES[src.site]}</h2>
            <Field label="Link title">
              <input className="input" value={linkTitle} placeholder="The page's title" onChange={(e) => changeLinkTitle(e.target.value)} />
            </Field>
            <div className="actions">
              <button className="link danger" onClick={() => void remove()}>Remove link</button>
            </div>
          </section>
        )}

        {src && (
          <section className="section">
            <SongPicker
              songs={pickerSongs}
              value={songText}
              picked={target}
              what="link"
              pickedHint={target && !elsewhere ? `This link is on this song${song.artist ? ` by ${song.artist}` : ''}. Open it to edit the song.` : undefined}
              newHint="Moves the link to a new song with this title."
              onType={(v) => { setSongText(v); setChosen(null) }}
              onPick={(s) => { setSongText(s.title); setChosen(s) }}
            />
            {elsewhere && (
              <div className="row">
                <button className="btn primary" disabled={moving} onClick={() => void move()}>
                  {moving ? 'Moving…' : target ? `Move link to ${target.title}` : 'Move link to a new song'}
                </button>
                <button className="btn" disabled={moving} onClick={resetSong}>Cancel</button>
              </div>
            )}
          </section>
        )}

        {rest.length > 0 && (
          <section className="section">
            <h2 className="eyebrow">Other resources on this song</h2>
            <div className="others">
              {rest.map((o) => (
                <button key={o.id} className="other" onClick={() => { void chrome.tabs.create({ url: isChart(o) ? chartUrl(song.id, o.id) : o.url }); opened(o.id) }}>
                  <span className="other-main">{SITE_NAMES[o.site]}{o.title || o.label ? ` · ${o.title || o.label}` : ''}</span>
                  <span className="other-sub">{openedText(o.lastOpenedAt, now)}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {typeof save === 'object' && <p className="error small">Couldn't save: {save.error} Your changes are still here; they'll be retried when you edit again.</p>}
        {error && <p className="error small">{error}</p>}
      </main>
      <Footer
        openLabel="Open in library ↗"
        onOpen={() => { void chrome.tabs.create({ url: songUrl(song.id) }); window.close() }}
        email={email}
        onSignOut={onSignOut}
      />
    </div>
  )
}
