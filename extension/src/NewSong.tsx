// Popup state 6.4 (extension/SPEC.md): this page isn't saved yet.
import { useRef, useState, type ReactNode } from 'react'
import { Timestamp } from 'firebase/firestore'
import { SITE_NAMES, cleanPageTitle, findSongByTitle, mergeTags, sourceFromParsed, type ParsedLink, type Status } from '@shared'
import { createSong, patchSong, type SongDoc } from './data'
import { libraryUrl } from './config'
import { Footer, Header } from './layout'
import { Field } from './ui'
import { SongPicker } from './SongPicker'

/** A new song always starts as Wishlist (SPEC §6.4). */
export const NEW_SONG_STATUS: Status = 'wishlist'

/** 222 -> "3:42", 3725 -> "1:02:05". */
function clock(total: number): string {
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const pad = (x: number) => String(x).padStart(2, '0')
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`
}

/**
 * The song a link should start on (SPEC §6.4): one with the guessed title, preferring the one with the guessed
 * artist too.
 */
export function preselectSong(songs: SongDoc[], parsed: ParsedLink): SongDoc | null {
  return parsed.titleGuess ? findSongByTitle(songs, parsed.titleGuess, parsed.artistGuess) ?? null : null
}

interface Props {
  uid: string
  parsed: ParsedLink
  /** The tab's title: kept on the link as its own title, separate from the song's title. */
  pageTitle: string
  /** Every song, for the picker. */
  songs: SongDoc[]
  email: string | null
  onSignOut: () => void
  /** YouTube: where the video is now, in seconds (offered as the link's start time). */
  playbackSec?: number
  /** Saved: show the saved-song view. */
  onSaved: (song: SongDoc) => void
  /** Shown at the bottom, e.g. the wrong-account hint. */
  hint?: ReactNode
}

export function NewSong({ uid, parsed, pageTitle, songs, playbackSec, email, onSignOut, onSaved, hint }: Props) {
  // Fixed per form, so a retry after a failed save overwrites the same song and link instead of adding another.
  const songId = useRef(crypto.randomUUID())
  const sourceId = useRef(crypto.randomUUID())
  const [preselect] = useState(() => preselectSong(songs, parsed))
  const [useStart, setUseStart] = useState(false)
  const [linkTitle, setLinkTitle] = useState(cleanPageTitle(pageTitle) ?? '')
  const [songText, setSongText] = useState(preselect?.title ?? parsed.titleGuess ?? '')
  /** A song picked from the suggestions (or the one the page points to); typing clears it. */
  const [chosen, setChosen] = useState<SongDoc | null>(preselect)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // The page's artist and tags guesses go with a new song only while the box still holds the guessed title.
  const typed = songText.trim()
  const guessesApply = !!parsed.titleGuess && findSongByTitle([{ title: parsed.titleGuess }], typed) !== undefined
  const newArtist = guessesApply ? parsed.artistGuess : null
  const newTags = guessesApply ? mergeTags([], parsed.suggestedTags) : []
  // The link goes to the chosen song; else to a song with the typed title (the one with the guessed artist, if
  // several share it); else to a new song.
  const attachTo = chosen ?? findSongByTitle(songs, typed, newArtist) ?? null

  const source = () => {
    const src = sourceFromParsed(parsed, { id: sourceId.current, label: null, title: linkTitle, now: Timestamp.now() })
    if (useStart && playbackSec !== undefined) {
      // The app opens a link's url as it is, so the time goes into the url too (the canonical key ignores it).
      const url = new URL(src.url)
      url.searchParams.set('t', String(playbackSec))
      src.url = url.toString()
      src.ytStartSec = playbackSec
    }
    return src
  }
  const where = parsed.site === 'other' ? 'this page' : `this ${SITE_NAMES[parsed.site]} page`

  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      if (attachTo) {
        onSaved(await patchSong(uid, attachTo, { sources: [...attachTo.sources, source()], tags: mergeTags(attachTo.tags, parsed.suggestedTags) }))
      } else {
        onSaved(await createSong(
          uid,
          songId.current,
          { title: typed, artist: newArtist?.trim() || null, keyRoot: null, keyMode: null, tags: newTags, status: NEW_SONG_STATUS },
          source(),
        ))
      }
    } catch (err) {
      // Keep the form as it is (SPEC §6: never close or reset silently).
      setError(err instanceof Error ? err.message : String(err))
      setBusy(false)
    }
  }

  const newHint = `Creates a new song${newArtist ? ` by ${newArtist}` : ''} with this title${newTags.length ? `, tagged ${newTags.join(', ')}` : ''}.`
  const openLibrary = () => { void chrome.tabs.create({ url: libraryUrl() }); window.close() }

  return (
    <div className="popup">
      <Header right={<span>Not saved yet</span>} />
      <main className="body">
        <p className="status-line">Filled in from {where}. Check and save.</p>
        <section className="section first">
          <h2 className="eyebrow">This link · {SITE_NAMES[parsed.site]}</h2>
          <Field label="Link title">
            <input className="input" value={linkTitle} placeholder="The page's title" onChange={(e) => setLinkTitle(e.target.value)} />
          </Field>
          {playbackSec !== undefined && (
            <label className="check">
              <input type="checkbox" checked={useStart} onChange={(e) => setUseStart(e.target.checked)} />
              <span>Start at {clock(playbackSec)} (where you are now)</span>
            </label>
          )}
        </section>
        <section className="section">
          <SongPicker
            songs={songs}
            value={songText}
            picked={attachTo}
            what="link"
            newHint={newHint}
            onType={(v) => { setSongText(v); setChosen(null) }}
            onPick={(s) => { setSongText(s.title); setChosen(s) }}
          />
        </section>
        {error && <p className="error small">Couldn't save: {error}</p>}
        {hint}
      </main>
      <Footer
        openLabel="Open library"
        onOpen={openLibrary}
        email={email}
        onSignOut={onSignOut}
        primary={
          <button className="btn primary big" disabled={busy || (!attachTo && !typed)} onClick={() => void save()}>
            {busy ? 'Saving…' : attachTo ? `Add to ${attachTo.title}` : 'Save to Guitarbook'}
          </button>
        }
      />
    </div>
  )
}
