import { useEffect, useState } from 'react'
import { onAuthStateChanged, type User } from 'firebase/auth'
import { auth } from './firebase'
import { DataProvider } from './data'
import { navigate, useRoute } from './router'
import { SignIn } from './screens/SignIn'
import { Library, loadView } from './screens/Library'
import { PlaylistScreen } from './screens/Playlists'
import { AddLink } from './screens/AddLink'
import { NewSong } from './screens/NewSong'
import { SongDetail } from './screens/SongDetail'
import { ChartEditor, ChartViewer, NewChart } from './screens/Chart'
import { Settings } from './screens/Settings'

/** #/ is the Songs view, unless Playlists was the view last chosen in this tab (specs/playlists.md §3.1). */
function LibraryHome() {
  const [view] = useState(loadView)
  useEffect(() => { if (view === 'playlists') navigate('/playlists', true) }, [view])
  return <Library view={view} />
}

function Routes() {
  const { path } = useRoute()
  if (path[0] === 'playlists') return <Library view="playlists" />
  if (path[0] === 'playlist' && path[1]) return <PlaylistScreen id={path[1]} />
  if (path[0] === 'add') return <AddLink />
  if (path[0] === 'settings') return <Settings />
  if (path[0] === 'new') return path[1] === 'chart' ? <NewChart /> : <NewSong />
  if (path[0] === 'song' && path[1]) {
    // Charts (SPEC §4.8): #/song/<id>/chart/new, #/song/<id>/chart/<sourceId>, #/song/<id>/chart/<sourceId>/edit
    if (path[2] === 'chart' && path[3]) {
      if (path[3] === 'new') return <ChartEditor songId={path[1]} sourceId={null} />
      return path[4] === 'edit' ? <ChartEditor songId={path[1]} sourceId={path[3]} /> : <ChartViewer songId={path[1]} sourceId={path[3]} />
    }
    // Song detail edits in place; an old "#/song/<id>/edit" link lands here too.
    return <SongDetail id={path[1]} />
  }
  return <LibraryHome />
}

export default function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined)
  useEffect(() => onAuthStateChanged(auth, setUser), [])
  if (user === undefined) return <main className="center muted">Loading…</main>
  if (!user) return <SignIn />
  return (
    <DataProvider uid={user.uid}>
      <Routes />
    </DataProvider>
  )
}
