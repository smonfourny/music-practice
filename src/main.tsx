import '@fontsource-variable/dm-sans'
import '@fontsource-variable/manrope'
import './style.css'
import { useCallback, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { AudioLines, CalendarDays, Guitar, Grid3x3, House, Library, Menu, Music2, Plus, Settings2, Square, Timer, TrendingUp, X } from 'lucide-react'
import { CalendarPage } from './calendar'
import { ChordsPage } from './chords'
import { LogDialog } from './forms'
import { ExercisePage, ExercisesPage, RepertoirePage } from './library'
import { metronome, useMetronome } from './metronome'
import { MetronomePage } from './metronome-view'
import { ProgressPage } from './progress'
import { clearSession, SerialPage, SessionPage } from './session'
import { ScalesPage } from './scales'
import { SettingsPage } from './settings'
import { api, ApiError, loadAll, StoreProvider, useRoute, useStore, type Data } from './store'
import { SpotPage } from './spot'
import { Today } from './today'
import { NewVersion, useNewVersion } from './version'

const nav = [['today', 'Today', House], ['exercises', 'Exercises', Library], ['repertoire', 'Repertoire', Music2], ['calendar', 'Calendar', CalendarDays], ['progress', 'Progress', TrendingUp], ['metronome', 'Metronome', Timer], ['chords', 'Chords', Grid3x3], ['scales', 'Scales', AudioLines], ['settings', 'Settings', Settings2]] as const
const Brand = () => <div className="brand"><span className="brandmark"><Guitar size={22} /></span><div><strong>Practice Room</strong><small>Guitar practice</small></div></div>

function Page({ route: [page, id] }: { route: string[] }) {
  switch (page) {
    case 'exercises': return id ? <ExercisePage key={id} id={id} /> : <ExercisesPage />
    case 'repertoire': return <RepertoirePage />
    case 'calendar': return <CalendarPage date={id} />
    case 'progress': return <ProgressPage />
    case 'metronome': return <MetronomePage key={id} start={id ? Number(id) : undefined} />
    case 'chords': return <ChordsPage />
    case 'scales': return <ScalesPage />
    case 'settings': return <SettingsPage />
    case 'session': return <SessionPage />
    case 'serial': return <SerialPage />
    case 'spot': return <SpotPage key={id} ids={id ? id.split(',') : []} />
    default: return <Today />
  }
}

function App() {
  const route = useRoute(), page = route[0] || 'today', { toast, dismiss } = useStore(), m = useMetronome(), stale = useNewVersion()
  const [menu, setMenu] = useState(false), [logging, setLogging] = useState(false)
  useEffect(() => setMenu(false), [route])
  useEffect(() => { document.title = `${nav.find(n => n[0] === page)?.[1] ?? 'Practice'} · Practice Room` }, [page])
  return <div className="app"><a className="skip" href="#main" onClick={e => { e.preventDefault(); document.getElementById('main')?.focus() }}>Skip to content</a>
    <aside className={menu ? 'sidebar open' : 'sidebar'} id="menu"><Brand /><nav aria-label="Main">{nav.map(([path, name, Icon]) => <a key={path} href={'#/' + path} className="nav" aria-current={page === path ? 'page' : undefined}><Icon size={19} />{name}</a>)}</nav></aside>
    {menu && <button className="scrim" aria-label="Close menu" onClick={() => setMenu(false)} />}
    <div className="main"><header className="top"><button className="icon mobile-only" aria-label={menu ? 'Close menu' : 'Open menu'} aria-expanded={menu} aria-controls="menu" onClick={() => setMenu(!menu)}>{menu ? <X /> : <Menu />}</button><span className="mobile-only top-name">Practice Room</span>
      <div className="actions end">{m.running && page !== 'metronome' && <button className="secondary stop" onClick={metronome.stop} aria-label={`Stop the metronome, ${m.bpm} BPM`}><Square size={14} /> {m.bpm} BPM</button>}<button className="primary" onClick={() => setLogging(true)}><Plus size={18} /> Log practice</button></div></header>
      {stale && !m.running && !['session', 'spot', 'serial'].includes(page) && <NewVersion />}<main className="content" id="main" tabIndex={-1}><Page route={route} /></main></div>
    <div className="toasts" role="status">{toast && <div className={toast.error ? 'toast error' : 'toast'}>{toast.text}<button className="icon" aria-label="Dismiss" onClick={dismiss}><X size={15} /></button></div>}</div>
    {logging && <LogDialog onClose={() => setLogging(false)} />}</div>
}

const messages: Record<string, string> = { cancelled: 'Sign-in was cancelled.', failed: 'Google sign-in did not complete. Please try again.', unconfigured: 'Google sign-in is not set up on this server yet.' }
function SignIn() {
  const problem = messages[new URLSearchParams(location.search).get('auth') ?? '']
  return <main className="sign-in"><div className="sign-card"><Brand /><h1>Practice less at once. Remember more.</h1><p>Practice Room plans when to return to each exercise, mixes contrasting material, and keeps your guitar journal in one private place.</p>
    {problem && <p className="notice" role="alert">{problem}</p>}
    <a className="google" href="/api/auth/google"><svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.7 1.2 9.2 3.6l6.9-6.9C35.9 2.4 30.5 0 24 0 14.6 0 6.5 5.4 2.6 13.2l8 6.2C12.4 13.7 17.7 9.5 24 9.5z" /><path fill="#4285F4" d="M47 24.6c0-1.6-.2-3.100-.4-4.600H24v9h12.900c-.6 3-2.300 5.500-4.800 7.200l7.700 6C44.400 38 47 31.900 47 24.600z" /><path fill="#FBBC05" d="M10.500 28.600a14.500 14.500 0 0 1 0-9.200l-8-6.200a24 24 0 0 0 0 21.600l8-6.200z" /><path fill="#34A853" d="M24 48c6.500 0 11.900-2.100 15.900-5.800l-7.700-6c-2.200 1.500-4.900 2.300-8.200 2.300-6.300 0-11.600-4.200-13.500-9.900l-8 6.200C6.500 42.600 14.600 48 24 48z" /></svg>Sign in with Google</a>
    <p className="hint">We store your name, email address and what you log. Nobody else can see it, and you can delete it all in Settings.</p></div></main>
}

function Root() {
  const [state, setState] = useState<Data | 'loading' | 'out' | Error>('loading')
  const load = useCallback(async () => {
    setState('loading')
    try { setState((await api<{ signedIn: boolean }>('GET', '/me')).signedIn ? await loadAll() : 'out') } catch (e) { setState(e instanceof ApiError && e.status === 401 ? 'out' : e as Error) }
  }, [])
  useEffect(() => { void load() }, [load])
  const signedOut = useCallback(() => { clearSession(); metronome.stop(); history.replaceState(null, '', '/'); setState('out') }, [])
  if (state === 'loading') return <main className="sign-in"><p role="status">Loading your practice…</p></main>
  if (state === 'out') return <SignIn />
  if (state instanceof Error) return <main className="sign-in"><div className="sign-card"><h1>Practice Room did not load</h1><p>{state.message}</p><button className="primary" onClick={load}>Try again</button></div></main>
  return <StoreProvider initial={state} onSignedOut={signedOut}><App /></StoreProvider>
}
// Cookies and sign-in need https. The browser remembers that after the first visit: see public/_headers.
if (location.protocol === 'http:' && location.hostname !== 'localhost') location.protocol = 'https:'
else createRoot(document.getElementById('root')!).render(<Root />)
