import { useEffect, useMemo, useState } from 'react'
import {
  KEY_ROOTS, NO_FILTERS, SORTS, STATUSES, activeFilterCount, collectTags, filterSongs, isChart, isStale, sortSongs,
  type Filters, type ResourceSite, type SortKey,
} from '@shared'
import { useSettings, useSongs, type SongDoc } from '../data'
import { keyText, sinceOpened, toDate } from '../format'
import { Chips, IconFilters, IconGear, IconPlus, IconSearch, IconX, Sheet, SITE_ICONS, StatusPill, Thumb } from '../ui'
import { navigate } from '../router'
import { PlaylistsList } from './Playlists'

const SORT_KEY = 'guitarbook.sort'

function loadSort(): SortKey {
  try {
    const v = window.localStorage.getItem(SORT_KEY)
    if (SORTS.some((s) => s.value === v)) return v as SortKey
  } catch {
    /* storage unavailable (private window, blocked): use the default */
  }
  return 'untouched'
}

function saveSort(sort: SortKey) {
  try {
    window.localStorage.setItem(SORT_KEY, sort)
  } catch {
    /* ignore */
  }
}

/** Sites as named on a Library row and in the Site filter (SPEC §4.2). Charts are "Chart" on a row, "My charts" in the filter. */
const SITE_SHORT: { site: ResourceSite; label: string; filterLabel?: string }[] = [
  { site: 'youtube', label: 'YouTube' },
  { site: 'ultimateguitar', label: 'UG' },
  { site: 'songsterr', label: 'Songsterr' },
  { site: 'chart', label: 'Chart', filterLabel: 'My charts' },
]

const FILTERS_KEY = 'guitarbook.filters'

/**
 * The filters and search last used in this tab (SPEC §4.2), so they're still set when you come back from a song.
 * sessionStorage: kept through reloads of the tab, but a new tab or a fresh launch starts unfiltered.
 */
function loadFilters(): Filters {
  try {
    const v = JSON.parse(window.sessionStorage.getItem(FILTERS_KEY) ?? 'null') as Partial<Filters> | null
    if (!v || typeof v !== 'object') return NO_FILTERS
    const strings = (x: unknown) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string') : [])
    return {
      query: typeof v.query === 'string' ? v.query : '',
      statuses: strings(v.statuses).filter((s) => STATUSES.some((o) => o.value === s)) as Filters['statuses'],
      tags: strings(v.tags),
      sites: strings(v.sites).filter((s) => SITE_SHORT.some((o) => o.site === s)) as Filters['sites'],
      keyRoot: typeof v.keyRoot === 'string' ? v.keyRoot : null,
    }
  } catch {
    return NO_FILTERS
  }
}

function saveFilters(f: Filters) {
  try {
    window.sessionStorage.setItem(FILTERS_KEY, JSON.stringify(f))
  } catch {
    /* ignore */
  }
}


/** First YouTube source with a video id (SPEC §4.2); playlist-only links have none. */
const thumbVideoId = (song: SongDoc) => song.sources.find((s) => s.site === 'youtube' && s.ytVideoId)?.ytVideoId

/** A song whose links are all on one tab site (Songsterr or Ultimate Guitar) gets that site's icon in place of the placeholder. Charts don't count. */
function siteIcon(song: SongDoc): string | undefined {
  const links = song.sources.filter((s) => !isChart(s))
  const site = links[0]?.site
  return site && links.every((s) => s.site === site) ? SITE_ICONS[site] : undefined
}


/** Controls a playlist row shows in Edit mode (specs/playlists.md §3.3). */
export interface RowEdit {
  first: boolean
  last: boolean
  onUp: () => void
  onDown: () => void
  onRemove: () => void
}

/**
 * A Library row (SPEC §4.2). Playlists use it too (specs/playlists.md §3.3), with the song's position at the far
 * left; in Edit mode it gets ↑ ↓ × and no longer opens the song.
 */
export function Row({ song, showThumb, staleDays, now, position, edit }: { song: SongDoc; showThumb: boolean; staleDays: number; now: Date; position?: number; edit?: RowEdit }) {
  const sites = SITE_SHORT.filter((s) => song.sources.some((src) => src.site === s.site)).map((s) => s.label)
  const sub = [song.artist, keyText(song.keyRoot, song.keyMode)].filter(Boolean).join(' · ')
  const since = sinceOpened(song.lastOpenedAt, now)
  const stale = isStale(toDate(song.lastOpenedAt), now, staleDays)
  const body = (
    <>
        {position !== undefined && <span className="row-pos">{position}</span>}
        {showThumb && <Thumb videoId={thumbVideoId(song)} icon={siteIcon(song)} />}
        <div className="row-main">
          <div className="row-title">{song.title}</div>
          {sub && <div className="row-sub">{sub}</div>}
          <div className="row-meta">
            <StatusPill status={song.status} />
            {sites.length > 0 && <span className="row-sites">{sites.join(' · ')}</span>}
          </div>
        </div>
        <div className={`row-since${stale ? ' stale' : ''}`}>
          <div className="since-big">{since.big}</div>
          <div className="since-small">{since.small}</div>
        </div>
    </>
  )
  if (edit) {
    return (
      <li className="row-editing">
        <div className="row-link">{body}</div>
        <div className="row-edit" role="group" aria-label={`Move or remove ${song.title}`}>
          <button type="button" className="icon-btn" aria-label={`Move ${song.title} up`} disabled={edit.first} onClick={edit.onUp}>↑</button>
          <button type="button" className="icon-btn" aria-label={`Move ${song.title} down`} disabled={edit.last} onClick={edit.onDown}>↓</button>
          <button type="button" className="icon-btn" aria-label={`Remove ${song.title} from this playlist`} onClick={edit.onRemove}><IconX /></button>
        </div>
      </li>
    )
  }
  return (
    <li>
      <a className="row-link" href={`#/song/${song.id}`}>{body}</a>
    </li>
  )
}

/** The Library's two views (specs/playlists.md §3.1): Songs at #/, Playlists at #/playlists. */
export type LibraryView = 'songs' | 'playlists'
const VIEW_KEY = 'guitarbook.libraryView'

/** The view last chosen in this tab (sessionStorage, like the filters), so coming back to #/ from a playlist returns to Playlists. */
export function loadView(): LibraryView {
  try {
    return window.sessionStorage.getItem(VIEW_KEY) === 'playlists' ? 'playlists' : 'songs'
  } catch {
    return 'songs'
  }
}

function saveView(view: LibraryView) {
  try {
    window.sessionStorage.setItem(VIEW_KEY, view)
  } catch {
    /* ignore */
  }
}

export function Library({ view = 'songs' }: { view?: LibraryView }) {
  useEffect(() => saveView(view), [view])
  const songs = useSongs()
  const { staleDays, showThumbnails } = useSettings()
  const [filters, setFilters] = useState<Filters>(loadFilters)
  const [sort, setSort] = useState<SortKey>(loadSort)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(() => filters.query !== '')
  useEffect(() => saveFilters(filters), [filters])

  useEffect(() => {
    if (!addOpen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setAddOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [addOpen])

  /** The search box is hidden until the search icon opens it; closing it clears the search so nothing stays filtered out of sight. */
  const toggleSearch = () => {
    if (searchOpen) set({ query: '' })
    setSearchOpen(!searchOpen)
  }

  const set = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }))
  const all = songs ?? []
  const shown = useMemo(() => sortSongs(filterSongs(all, filters), sort), [all, filters, sort])
  const allTags = useMemo(() => collectTags(all), [all])
  const roots = useMemo(() => KEY_ROOTS.filter((k) => all.some((s) => s.keyRoot === k)), [all])
  const now = new Date()

  // Badge on the filters icon: every choice made in the filters sheet (the search box isn't counted).
  const filterCount = activeFilterCount(filters)
  const filtered = filters.query.trim() !== '' || filterCount > 0
  const clearSheetFilters = () => set({ statuses: [], tags: [], sites: [], keyRoot: null })

  // Order in the filters sheet (SPEC §4.2): the in-progress statuses, then Wishlist.
  const statusOrder = ['learning', 'polishing', 'canplay', 'wishlist'] as const
  const statusOptions = statusOrder.map((v) => STATUSES.find((s) => s.value === v)!)

  return (
    <main className="screen">
      <header className="topbar">
        <h1 className="big-title">Library</h1>
        <div className="topbar-actions">
          {view === 'songs' && all.length > 0 && (
            <button type="button" className={`icon-btn${searchOpen ? ' on' : ''}`} aria-label={searchOpen ? 'Close search' : 'Search'} aria-expanded={searchOpen} aria-controls="library-search" onClick={toggleSearch}>
              <IconSearch />
            </button>
          )}
          {view === 'songs' && all.length > 0 && (
            <button
              type="button"
              className={`icon-btn badge-host${filterCount ? ' on' : ''}`}
              aria-label={filterCount ? `Filters, ${filterCount} on` : 'Filters'}
              aria-haspopup="dialog"
              onClick={() => setFiltersOpen(true)}
            >
              <IconFilters />
              {filterCount > 0 && <span className="badge" aria-hidden="true">{filterCount}</span>}
            </button>
          )}
          <a className="icon-btn" href="#/settings" aria-label="Settings"><IconGear /></a>
        </div>
      </header>

      <div className="view-switch-row">
        <div className="seg-toggle view-switch" role="group" aria-label="Library view">
          {([['songs', 'Songs'], ['playlists', 'Playlists']] as const).map(([v, label]) => (
            <button key={v} type="button" className={view === v ? 'on' : undefined} aria-pressed={view === v} onClick={() => { if (v === view) return; saveView(v); navigate(v === 'songs' ? '/' : '/playlists', true) }}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {view === 'playlists' ? <PlaylistsList /> : <>
      {songs === null ? (
        <p className="muted pad">Loading…</p>
      ) : all.length === 0 ? (
        <div className="empty">
          <p className="muted">Nothing here yet. Paste a link to a song or lesson to start your library.</p>
          <a className="btn primary" href="#/add">Add link</a>
        </div>
      ) : (
        <>
          {searchOpen && (
            <div className="pad" id="library-search">
              <label className="search">
                <IconSearch />
                <input
                  type="search"
                  autoFocus
                  aria-label="Search songs, artists, tags"
                  placeholder="Search songs, artists, tags"
                  value={filters.query}
                  onChange={(e) => set({ query: e.target.value })}
                  onKeyDown={(e) => { if (e.key === 'Escape' && !filters.query) toggleSearch() }}
                />
              </label>
            </div>
          )}

          <div className="count-line">
            <span className="muted" aria-live="polite">{shown.length} {shown.length === 1 ? 'item' : 'items'}</span>
            <label className="sort">
              <span className="sr-only">Sort by</span>
              <select value={sort} onChange={(e) => { const v = e.target.value as SortKey; setSort(v); saveSort(v) }}>
                {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            </label>
          </div>

          {shown.length === 0 ? (
            <div className="empty">
              <p className="muted">Nothing matches these filters.</p>
              {filtered && <button className="btn" onClick={() => setFilters(NO_FILTERS)}>Clear filters</button>}
            </div>
          ) : (
            <ul className="list">
              {shown.map((s) => <Row key={s.id} song={s} showThumb={showThumbnails} staleDays={staleDays} now={now} />)}
            </ul>
          )}
        </>
      )}

      {addOpen && <div className="add-backdrop" onClick={() => setAddOpen(false)} />}
      {addOpen && (
        <div className="add-menu" id="add-menu" role="menu" aria-label="Add">
          <a role="menuitem" href="#/new">Song</a>
          <a role="menuitem" href="#/add">Link</a>
          <a role="menuitem" href="#/new/chart">Chart</a>
        </div>
      )}
      <button type="button" className={`fab${addOpen ? ' open' : ''}`} aria-label="Add" aria-haspopup="menu" aria-expanded={addOpen} aria-controls="add-menu" onClick={() => setAddOpen((o) => !o)}><IconPlus /></button>

      {filtersOpen && (
        <Sheet title="Filters" onClose={() => setFiltersOpen(false)}>
          <section className="filter-group">
            <h3 className="field-label">Status <span className="hint">· any of these</span></h3>
            <div className="chips">
              {statusOptions.map((o) => {
                const on = filters.statuses.includes(o.value)
                return (
                  <button key={o.value} type="button" aria-pressed={on} className={`chip tag${on ? ' on' : ''}`} onClick={() => set({ statuses: on ? filters.statuses.filter((x) => x !== o.value) : [...filters.statuses, o.value] })}>
                    {o.label}
                  </button>
                )
              })}
            </div>
          </section>

          <section className="filter-group">
            <h3 className="field-label">Tags <span className="hint">· all of these</span></h3>
            {allTags.length === 0 ? (
              <p className="muted small">No tags yet. Add tags on a song's page.</p>
            ) : (
              <div className="chips">
                {allTags.map((t) => {
                  const on = filters.tags.some((x) => x.toLowerCase() === t.toLowerCase())
                  return (
                    <button key={t} type="button" aria-pressed={on} className={`chip tag${on ? ' on' : ''}`} onClick={() => set({ tags: on ? filters.tags.filter((x) => x.toLowerCase() !== t.toLowerCase()) : [...filters.tags, t] })}>
                      {t}
                    </button>
                  )
                })}
              </div>
            )}
          </section>

          <section className="filter-group">
            <h3 className="field-label">Site <span className="hint">· has any of these</span></h3>
            <div className="chips" role="group" aria-label="Site">
              {SITE_SHORT.map((s) => {
                const on = filters.sites.includes(s.site)
                return (
                  <button key={s.site} type="button" aria-pressed={on} className={`chip tag${on ? ' on' : ''}`} onClick={() => set({ sites: on ? filters.sites.filter((x) => x !== s.site) : [...filters.sites, s.site] })}>
                    {s.filterLabel ?? s.label}
                  </button>
                )
              })}
            </div>
          </section>

          <section className="filter-group">
            <h3 className="field-label">Key</h3>
            {roots.length === 0 ? (
              <p className="muted small">No keys yet. Set a song's key on its page.</p>
            ) : (
              <Chips<string> label="Key" value={filters.keyRoot ?? 'any'} onChange={(v) => set({ keyRoot: v === 'any' ? null : v })} options={[{ value: 'any', label: 'Any' }, ...roots.map((k) => ({ value: k, label: k }))]} />
            )}
          </section>

          <div className="row sheet-actions">
            <button className="btn" disabled={!filterCount} onClick={clearSheetFilters}>Clear all</button>
            <button className="btn primary" onClick={() => setFiltersOpen(false)}>Show {shown.length} {shown.length === 1 ? 'item' : 'items'}</button>
          </div>
        </Sheet>
      )}
      </>}
    </main>
  )
}
