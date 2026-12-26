import { useEffect, useMemo, useRef, useState } from 'react'
import './App.css'

const API = import.meta.env.VITE_API_BASE || 'http://127.0.0.1:8000'
const TOKEN_KEY = 'clariv.token'
const PREF_KEY = 'clariv.preferences'
const BOOKS = [
  { id: 'pride-and-prejudice', title: 'Pride and Prejudice', author: 'Jane Austen', year: '1813', category: 'Fiction', cover: 'rose', minutes: 18, source: 'Project Gutenberg', url: 'https://www.gutenberg.org/ebooks/1342', note: 'Austen’s sparkling study of first impressions, family and social expectation.' },
  { id: 'the-time-machine', title: 'The Time Machine', author: 'H. G. Wells', year: '1895', category: 'Science fiction', cover: 'ink', minutes: 12, source: 'Project Gutenberg', url: 'https://www.gutenberg.org/ebooks/35', note: 'A Victorian inventor travels into a future shaped by class and time.' },
  { id: 'walden', title: 'Walden', author: 'Henry David Thoreau', year: '1854', category: 'Essays', cover: 'moss', minutes: 22, source: 'Project Gutenberg', url: 'https://www.gutenberg.org/ebooks/205', note: 'A thoughtful experiment in attention, work and living deliberately.' },
  { id: 'the-yellow-wallpaper', title: 'The Yellow Wallpaper', author: 'Charlotte Perkins Gilman', year: '1892', category: 'Short stories', cover: 'blue', minutes: 9, source: 'Project Gutenberg', url: 'https://www.gutenberg.org/ebooks/1952', note: 'A landmark story about confinement, care and a room’s changing meaning.' },
  { id: 'the-art-of-war', title: 'The Art of War', author: 'Sun Tzu', year: 'c. 500 BCE', category: 'Philosophy', cover: 'clay', minutes: 21, source: 'Project Gutenberg', url: 'https://www.gutenberg.org/ebooks/132', note: 'An enduring collection of reflections on preparation and strategy.' },
  { id: 'little-women', title: 'Little Women', author: 'Louisa May Alcott', year: '1868', category: 'Fiction', cover: 'ochre', minutes: 30, source: 'Project Gutenberg', url: 'https://www.gutenberg.org/ebooks/514', note: 'Four sisters shape a life together through work, friendship and ambition.' },
]
const CATEGORIES = ['All books', 'Fiction', 'Short stories', 'Essays', 'Science fiction', 'Philosophy']
const LANGUAGES = ['English', 'Assamese', 'Bengali', 'Bodo', 'Dogri', 'Gujarati', 'Hindi', 'Kannada', 'Kashmiri', 'Konkani', 'Maithili', 'Malayalam', 'Manipuri', 'Marathi', 'Nepali', 'Odia', 'Punjabi', 'Sanskrit', 'Santali', 'Sindhi', 'Tamil', 'Telugu', 'Urdu']
const SPEECH_LANGUAGES = ['English', 'Hindi', 'Tamil', 'Telugu', 'Kannada', 'Malayalam', 'Bengali', 'Marathi', 'Gujarati', 'Punjabi', 'Odia']
const LANGUAGES_MAP = { English: 'en-IN', Assamese: 'as-IN', Bengali: 'bn-IN', Bodo: 'brx-IN', Dogri: 'doi-IN', Gujarati: 'gu-IN', Hindi: 'hi-IN', Kannada: 'kn-IN', Kashmiri: 'ks-IN', Konkani: 'kok-IN', Maithili: 'mai-IN', Malayalam: 'ml-IN', Manipuri: 'mni-IN', Marathi: 'mr-IN', Nepali: 'ne-IN', Odia: 'od-IN', Punjabi: 'pa-IN', Sanskrit: 'sa-IN', Santali: 'sat-IN', Sindhi: 'sd-IN', Tamil: 'ta-IN', Telugu: 'te-IN', Urdu: 'ur-IN' }
const SAMPLE_TEXT = [
  'It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife.',
  'However little known the feelings or views of such a man may be on his first entering a neighbourhood, this truth is so well fixed in the minds of the surrounding families, that he is considered the rightful property of some one or other of their daughters.',
  '“My dear Mr. Bennet,” said his lady to him one day, “have you heard that Netherfield Park is let at last?”',
]

const NAV = [
  ['dashboard', 'Overview', 'grid'], ['library', 'My library', 'book'], ['reader', 'Reading room', 'read'],
  ['debate', 'Debate the page', 'spark'], ['documents', 'Scan & study', 'scan'], ['listen', 'Listen & follow', 'audio'],
  ['story', 'Story studio', 'pen'], ['insights', 'Your progress', 'chart'],
]

const iconPaths = {
  grid: <><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>,
  book: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21z"/><path d="M4 5.5v13A2.5 2.5 0 0 1 6.5 16H20M8 7h8"/></>,
  read: <><path d="M12 7v14M12 7C8.5 3.4 4 4 3 4v14c3.2-.5 6.6.1 9 3M12 7c3.5-3.6 8-3 9-3v14c-3.2-.5-6.6.1-9 3"/></>,
  spark: <><path d="m12 3 1.6 5.4L19 10l-5.4 1.6L12 17l-1.6-5.4L5 10l5.4-1.6z"/><path d="m19 16 .8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/></>,
  scan: <><path d="M4 7V5a1 1 0 0 1 1-1h2M17 4h2a1 1 0 0 1 1 1v2M20 17v2a1 1 0 0 1-1 1h-2M7 20H5a1 1 0 0 1-1-1v-2"/><path d="M5 12h14M7.5 9.5h.01M16.5 9.5h.01M8.5 15.5c2.1 1.7 4.9 1.7 7 0"/></>,
  audio: <><path d="M3 10v4M7 7v10M11 4v16M15 7v10M19 10v4"/></>,
  pen: <><path d="m4 20 4.2-.9L19 8.3 15.7 5 5 15.8zM14.5 6.2l3.3 3.3"/></>,
  chart: <><path d="M4 19V5M4 19h17"/><path d="m7 15 3.5-4 3 2 5-6"/><path d="M16 7h2.5v2.5"/></>,
  search: <><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 5 5"/></>,
  arrow: <><path d="M5 12h14M13 6l6 6-6 6"/></>,
  play: <path d="m8 5 11 7-11 7z"/>,
  pause: <><path d="M8 5v14M16 5v14"/></>,
  close: <><path d="m6 6 12 12M18 6 6 18"/></>,
  check: <path d="m5 12 4 4L19 6"/>,
  bookmark: <path d="M6 4h12v17l-6-4-6 4z"/>,
  settings: <><circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1a2 2 0 1 1-2.8 2.8l-.1-.1a2 2 0 0 0-3.4 1.4v.3a2 2 0 1 1-4 0v-.2A2 2 0 0 0 5.8 17l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A2 2 0 0 0 1.6 11H1.5a2 2 0 1 1 0-4h.2A2 2 0 0 0 3 3.6l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A2 2 0 0 0 9.2-.6v-.2a2 2 0 1 1 4 0v.2a2 2 0 0 0 3.4 1.4l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a2 2 0 0 0 1.4 3.4h.2a2 2 0 1 1 0 4h-.2a2 2 0 0 0-1.5 4z" transform="translate(2 2) scale(.82)"/></>,
  menu: <><path d="M4 7h16M4 12h16M4 17h16"/></>,
  mic: <><rect x="8" y="3" width="8" height="12" rx="4"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6"/></>,
  translate: <><path d="M3 6h12M9 4v2c0 6-3 9-6 11M5 10c1 2 3 4 5 5M13 20l4-10 4 10M14.5 17h5"/></>,
}

function Icon({ name, size = 19, className = '' }) {
  return <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{iconPaths[name] || iconPaths.spark}</svg>
}

function readPrefs() {
  try { return { dyslexia: false, fontSize: 21, spacing: 1.75, ...JSON.parse(localStorage.getItem(PREF_KEY) || '{}') } } catch { return { dyslexia: false, fontSize: 21, spacing: 1.75 } }
}
function getToken() { return localStorage.getItem(TOKEN_KEY) }
async function api(path, options = {}) {
  const token = getToken()
  const headers = { ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(options.headers || {}) }
  const response = await fetch(`${API}${path}`, { ...options, headers })
  if (!response.ok) {
    let detail = `Request failed (${response.status})`
    try { const body = await response.json(); detail = typeof body.detail === 'string' ? body.detail : body.message || detail } catch { /* API may return a non-JSON error. */ }
    throw new Error(detail)
  }
  return response
}
function getInitialStats() {
  try { return { minutes: 0, streak: 0, xp: 0, progress: 0, days: {}, ...JSON.parse(localStorage.getItem('clariv.stats.v2') || '{}') } } catch { return { minutes: 0, streak: 0, xp: 0, progress: 0, days: {} } }
}
function saveLocalStats(stats) { localStorage.setItem('clariv.stats.v2', JSON.stringify(stats)) }
function getRecentDays(days = {}) {
  return Array.from({ length: 7 }, (_, index) => { const date = new Date(); date.setHours(12, 0, 0, 0); date.setDate(date.getDate() - (6 - index)); const key = date.toISOString().slice(0, 10); return { day: new Intl.DateTimeFormat('en', { weekday: 'short' }).format(date), value: days[key] || 0 } })
}
function countStreak(days = {}) {
  const cursor = new Date(); cursor.setHours(12, 0, 0, 0)
  if (!days[cursor.toISOString().slice(0, 10)]) cursor.setDate(cursor.getDate() - 1)
  let streak = 0
  while (days[cursor.toISOString().slice(0, 10)]) { streak += 1; cursor.setDate(cursor.getDate() - 1) }
  return streak
}

function BookCover({ book, compact = false }) {
  return <div className={`book-cover cover-${book.cover}${compact ? ' cover-compact' : ''}`} aria-label={`Cover of ${book.title}`}>
    <span className="cover-mark">C</span><div className="cover-rule"/><span className="cover-title">{book.title}</span><span className="cover-author">{book.author}</span><span className="cover-year">{book.year}</span>
  </div>
}

function PageHeading({ eyebrow, title, detail, action }) {
  return <div className="page-heading"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1>{detail && <p>{detail}</p>}</div>{action}</div>
}

function App() {
  const [view, setView] = useState('dashboard')
  const [user, setUser] = useState(null)
  const [authOpen, setAuthOpen] = useState(false)
  const [authMode, setAuthMode] = useState('login')
  const [toast, setToast] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const [prefs, setPrefs] = useState(readPrefs)
  const [stats, setStats] = useState(getInitialStats)
  const [activeBook, setActiveBook] = useState(BOOKS[0])
  const [apiReady, setApiReady] = useState(null)
  const [readingPosition, setReadingPosition] = useState(0)

  useEffect(() => {
    api('/api/health').then((r) => r.json()).then((data) => setApiReady(data.sarvam_key_configured)).catch(() => setApiReady(false))
    if (getToken()) api('/api/auth/me').then((r) => r.json()).then((data) => setUser(data.user)).catch(() => localStorage.removeItem(TOKEN_KEY))
  }, [])
  useEffect(() => {
    if (!user) return undefined
    let active = true
    api('/api/progress').then((response) => response.json()).then((data) => {
      if (!active) return
      const days = Object.fromEntries((data.days || []).map((day) => [day.day, day.minutes]))
      const book = (data.books || []).find((item) => item.book_id === activeBook.id)
      const next = { minutes: Object.values(days).reduce((sum, value) => sum + value, 0), streak: countStreak(days), xp: (data.days || []).reduce((sum, day) => sum + day.xp, 0), progress: book?.percent || 0, days }
      setStats(next); saveLocalStats(next)
      if (book) setReadingPosition(book.position || 0)
    }).catch(() => {})
    return () => { active = false }
  }, [user?.id, activeBook.id])
  useEffect(() => { document.documentElement.dataset.theme = localStorage.getItem('clariv.theme') || 'paper' }, [])
  useEffect(() => { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)) }, [prefs])
  useEffect(() => { if (toast) { const timer = setTimeout(() => setToast(''), 4000); return () => clearTimeout(timer) } }, [toast])

  const move = (next) => { setView(next); setMenuOpen(false); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  const showToast = (text) => setToast(text)
  const updateStats = (minutes = 1) => {
    setStats((old) => {
      const day = new Date().toISOString().slice(0, 10)
      const days = { ...(old.days || {}), [day]: (old.days?.[day] || 0) + minutes }
      const next = { ...old, days, minutes: Object.values(days).reduce((sum, value) => sum + value, 0), streak: countStreak(days), xp: old.xp + minutes * 5, progress: Math.min(100, old.progress + 12) }
      saveLocalStats(next)
      return next
    })
    if (user) api('/api/progress', { method: 'POST', body: JSON.stringify({ book_id: activeBook.id, percent: Math.min(100, stats.progress + 12), position: readingPosition, minutes }) }).catch(() => {})
  }
  const setReadingPrefs = (change) => setPrefs((old) => ({ ...old, ...change }))
  const handleAuth = (session) => { localStorage.setItem(TOKEN_KEY, session.token); setUser(session.user); setAuthOpen(false); showToast(`Welcome to Clariv, ${session.user.name}.`) }
  const signOut = () => { api('/api/auth/logout', { method: 'POST' }).catch(() => {}); localStorage.removeItem(TOKEN_KEY); setUser(null); showToast('You are signed out. Your local reading settings stay on this device.') }

  const props = { move, user, setAuthOpen, showToast, stats, updateStats, prefs, setReadingPrefs, activeBook, setActiveBook, apiReady, readingPosition, setReadingPosition }
  const pages = {
    dashboard: <Dashboard {...props} />,
    library: <Library {...props} />,
    reader: <Reader {...props} />,
    debate: <Debate {...props} />,
    documents: <Documents {...props} />,
    listen: <Listen {...props} />,
    story: <StoryStudio {...props} />,
    insights: <Insights {...props} />,
    settings: <Settings {...props} signOut={signOut} />,
    profile: <Profile {...props} />,
  }
  const navItem = (item) => <button key={item[0]} className={`nav-item${view === item[0] ? ' active' : ''}`} onClick={() => move(item[0])}><Icon name={item[2]} /><span>{item[1]}</span>{item[0] === 'library' && <b className="nav-count">06</b>}</button>

  return <div className="app-shell">
    <aside className={`sidebar${menuOpen ? ' sidebar-open' : ''}`}>
      <button className="brand" onClick={() => move('dashboard')} aria-label="Clariv overview"><span className="brand-symbol"><span/><span/><span/></span><span className="brand-name">clariv<span>.</span></span></button>
      <div className="side-overline">YOUR READING DESK</div>
      <nav className="primary-nav" aria-label="Main navigation">{NAV.slice(0, 2).map(navItem)}<div className="nav-divider"/>{NAV.slice(2, 4).map(navItem)}<div className="nav-divider"/>{NAV.slice(4, 6).map(navItem)}<div className="nav-divider"/>{NAV.slice(6).map(navItem)}</nav>
      <div className="sidebar-spacer"/>
      <button className="sidebar-reading-card" onClick={() => move('reader')}><span className="mini-label">BACK TO YOUR BOOK</span><span className="side-book-row"><span className="side-book-thumb"/><span><b>{activeBook.title}</b><small>Your place · {stats.progress}%</small></span></span><span className="side-progress"><i style={{ width: `${stats.progress}%` }}/></span><span className="side-read-link">Continue reading <Icon name="arrow" size={14}/></span></button>
      <button className="nav-item side-settings" onClick={() => move('settings')}><Icon name="settings"/><span>Preferences</span></button>
      <button className="profile-chip" onClick={() => user ? move('profile') : (setAuthMode('login'), setAuthOpen(true))}><span className="avatar">{user ? user.name.slice(0, 1).toUpperCase() : 'R'}</span><span><b>{user?.name || 'Reader account'}</b><small>{user?.email || 'Sign in to sync your shelf'}</small></span><span className="more-dots">···</span></button>
    </aside>

    <div className="main-column">
      <header className="topbar"><button className="mobile-menu" onClick={() => setMenuOpen((open) => !open)} aria-label="Open navigation"><Icon name="menu"/></button><div className="breadcrumb"><span>Clariv</span><i>/</i><b>{NAV.find((item) => item[0] === view)?.[1] || (view === 'settings' ? 'Preferences' : 'Profile')}</b></div><div className="topbar-actions"><div className="streak-pill"><span className="streak-glyph">✳</span><span><b>{stats.streak} day streak</b><small>Keep your rhythm</small></span></div><button className="top-avatar" onClick={() => user ? move('profile') : (setAuthMode('login'), setAuthOpen(true))}>{user ? user.name.slice(0, 1).toUpperCase() : 'R'}</button></div></header>
      <main className="main-content">{pages[view]}</main>
      <footer className="app-footer"><span>clariv<span>.</span> · Read More. Understand Deeper. Remember Longer.</span><span className={`api-state${apiReady ? ' online' : ''}`}><i/>{apiReady === null ? 'Connecting to Sarvam' : apiReady ? 'Sarvam AI connected' : 'Sarvam key needed for AI features'}</span></footer>
    </div>
    {authOpen && <AuthDialog mode={authMode} setMode={setAuthMode} onClose={() => setAuthOpen(false)} onSuccess={handleAuth}/>}
    {toast && <div role="status" className="toast"><span className="toast-check"><Icon name="check" size={16}/></span>{toast}<button onClick={() => setToast('')} aria-label="Dismiss"><Icon name="close" size={15}/></button></div>}
  </div>
}

function AuthDialog({ mode, setMode, onClose, onSuccess }) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const submit = async (event) => {
    event.preventDefault(); setLoading(true); setError('')
    try {
      const response = await api(`/api/auth/${mode === 'register' ? 'register' : 'login'}`, { method: 'POST', body: JSON.stringify({ name, email, password }) })
      onSuccess(await response.json())
    } catch (err) { setError(err.message || 'Could not connect to Clariv API.') } finally { setLoading(false) }
  }
  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><section className="auth-modal" role="dialog" aria-modal="true" aria-labelledby="auth-title"><button className="modal-close" onClick={onClose} aria-label="Close"><Icon name="close"/></button><div className="auth-mark">c.</div><div className="eyebrow">A SHELF THAT REMEMBERS YOU</div><h2 id="auth-title">{mode === 'register' ? 'Make room for ideas.' : 'Welcome back.'}</h2><p>Save your reading place, highlights and stories across sessions.</p><form onSubmit={submit}>{mode === 'register' && <label>Your name<input autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} placeholder="How should we greet you?" required/></label>}<label>Email address<input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" required/></label><label>Password<input type="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} value={password} onChange={(event) => setPassword(event.target.value)} minLength="8" placeholder="At least 8 characters" required/></label>{error && <div className="form-error">{error}</div>}<button className="button-primary full-button" disabled={loading}>{loading ? 'Please wait…' : mode === 'register' ? 'Create my account' : 'Sign in'} <Icon name="arrow" size={16}/></button></form><div className="auth-switch">{mode === 'register' ? 'Already have a shelf?' : 'New to Clariv?'} <button onClick={() => setMode(mode === 'register' ? 'login' : 'register')}>{mode === 'register' ? 'Sign in' : 'Create an account'}</button></div></section></div>
}

function Dashboard({ move, setAuthOpen, user, stats, activeBook, setActiveBook }) {
  const dayLabel = new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date())
  const recent = getRecentDays(stats.days)
  const weeklyMinutes = recent.reduce((sum, day) => sum + day.value, 0)
  const maxDaily = Math.max(1, ...recent.map((day) => day.value))
  const formattedWeekly = `${Math.floor(weeklyMinutes / 60)}h ${String(weeklyMinutes % 60).padStart(2, '0')}m`
  return <div className="dashboard page-enter">
    <div className="dashboard-greeting"><div><div className="eyebrow">{dayLabel.toUpperCase()} <span className="eyebrow-dot">·</span> YOUR READING DAY</div><h1>{user ? `Good to see you, ${user.name.split(' ')[0]}.` : 'A quieter kind of progress.'}</h1><p>One page of attention can lead to a whole new point of view.</p></div><button className="button-quiet auth-shortcut" onClick={() => user ? move('profile') : setAuthOpen(true)}>{user ? 'Your account' : 'Sign in to sync'} <Icon name="arrow" size={15}/></button></div>
    <section className="hero-panel"><div className="hero-copy"><div className="hero-kicker"><span className="live-dot"/> YOUR DAILY READING RITUAL</div><h2>Give a good idea<br/><em>some room to stay.</em></h2><p>Read with a little more focus. Leave with an idea worth returning to.</p><div className="hero-actions"><button className="button-primary" onClick={() => { setActiveBook(BOOKS[0]); move('reader') }}>Pick up your book <Icon name="arrow" size={17}/></button><span className="hero-time"><Icon name="read" size={16}/> A 12-minute reading session</span></div></div><div className="hero-art"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="sun-disc"/><div className="floating-page page-back"><span>ON ATTENTION</span><i/></div><div className="floating-page page-front"><span>THE ART OF</span><b>Reading</b><small>A small daily practice</small><i/></div><div className="art-caption"><span>01 / 07</span><i/><span>CHAPTER ONE</span></div></div></section>
    <div className="dashboard-grid"><div className="dashboard-main"><section className="section-block"><div className="section-title-row"><div><div className="eyebrow">YOUR SHELF</div><h2>Continue the conversation</h2></div><button className="text-link" onClick={() => move('library')}>Explore library <Icon name="arrow" size={15}/></button></div><div className="continue-book"><BookCover book={activeBook} compact/><div className="continue-info"><span className="mini-label">NOW READING · CHAPTER 1</span><h3>{activeBook.title}</h3><p>{activeBook.author} <span>·</span> {activeBook.category === 'Uploaded' ? 'Your document' : 'Public domain'}</p><div className="progress-with-label"><div className="progress-track"><i style={{ width: `${stats.progress}%` }}/></div><span>{stats.progress}%</span></div><button className="button-quiet" onClick={() => move('reader')}>Return to the page <Icon name="arrow" size={14}/></button></div><div className="continue-note"><span className="note-mark">“</span><p>“I declare after all there is no enjoyment like reading!”</p><small>— Caroline Bingley</small></div></div></section>
      <section className="section-block picks-section"><div className="section-title-row"><div><div className="eyebrow">A FEW GOOD NEXTS</div><h2>Made for an open hour</h2></div><button className="text-link" onClick={() => move('library')}>See all titles <Icon name="arrow" size={15}/></button></div><div className="book-row">{BOOKS.slice(1, 4).map((book) => <button key={book.id} className="pick-book" onClick={() => { setActiveBook(book); move('library') }}><BookCover book={book}/><span className="pick-meta"><b>{book.title}</b><small>{book.author}</small><em>{book.minutes} min read</em></span></button>)}</div></section></div>
      <aside className="dashboard-rail"><section className="streak-card"><div className="rail-title"><div><div className="eyebrow">YOUR RHYTHM</div><h3>Small pages add up.</h3></div><span className="streak-icon">✳</span></div><div className="week-row">{recent.map(({ day, value }, index) => <div key={day + index} className={`week-day${value > 0 ? ' done' : ''}`}><i>{value > 0 ? '✓' : ''}</i><span>{day[0]}</span></div>)}</div><div className="streak-divider"/><div className="stat-pair"><div><b>{weeklyMinutes}<small> min</small></b><span>read this week</span></div><div><b>{stats.xp}<small> XP</small></b><span>earned by reading</span></div></div><button className="rail-link" onClick={() => move('insights')}>See your reading log <Icon name="arrow" size={14}/></button></section>
        <section className="weekly-card"><div className="rail-title"><div><div className="eyebrow">THE LAST SEVEN DAYS</div><h3>Your reading, in moments.</h3></div><span className="weekly-icon"><Icon name="chart"/></span></div><div className="mini-chart">{recent.map(({ day, value }, index) => <div key={day + index} className="chart-column"><div className={`chart-bar${index === recent.length - 1 ? ' today' : ''}`} style={{ height: `${value ? Math.max(8, value / maxDaily * 65) : 3}%` }} title={`${value} minutes`}/><span>{day[0]}</span></div>)}</div><div className="chart-caption"><span>WEEKLY READING TIME</span><b>{formattedWeekly}</b></div></section>
        <section className="challenge-card"><span className="challenge-mark">02</span><div className="eyebrow">TODAY’S INVITATION</div><h3>Keep one idea<br/>in your own words.</h3><p>After the next page, write one question you want to carry with you.</p><button className="rail-link" onClick={() => move('debate')}>Try the reflection <Icon name="arrow" size={14}/></button></section></aside></div>
    <section className="integrations-note"><div><div className="eyebrow">THE READING COMPANION BEHIND THE PAGE</div><h2>One connected reading loop.</h2><p>Understand the passage. Hear it in your language. Put its ideas to the test.</p></div><div className="integration-pills"><span><i>01</i> Sarvam 105B</span><span><i>02</i> Saaras</span><span><i>03</i> Bulbul</span><span><i>04</i> Mayura</span><span><i>05</i> Document AI</span><span><i>06</i> Prism</span></div></section>
  </div>
}

function Library({ move, setActiveBook, showToast }) {
  const [category, setCategory] = useState('All books')
  const [search, setSearch] = useState('')
  const filtered = useMemo(() => BOOKS.filter((book) => (category === 'All books' || book.category === category) && `${book.title} ${book.author} ${book.category}`.toLowerCase().includes(search.toLowerCase())), [category, search])
  const openBook = (book) => {
    if (book.id === 'pride-and-prejudice') { setActiveBook(book); move('reader') }
    else window.open(book.url, '_blank', 'noopener,noreferrer')
  }
  return <div className="page-enter library-page"><PageHeading eyebrow="A SHELF WITH ROOM TO WANDER" title="The library" detail="A small, growing collection of works you can read freely. Every edition links to its public-domain source." action={<button className="button-primary" onClick={() => move('documents')}><Icon name="scan" size={16}/> Add your own pages</button>}/>
    <div className="library-toolbar"><div className="search-field"><Icon name="search" size={18}/><input aria-label="Search the library" placeholder="Search books, writers, ideas…" value={search} onChange={(event) => setSearch(event.target.value)}/><span>⌘ K</span></div><button className="filter-button" onClick={() => showToast('The library shows public-domain works and source links.')}>Newest additions <span>⌄</span></button></div>
    <div className="category-tabs">{CATEGORIES.map((item) => <button key={item} className={category === item ? 'selected' : ''} onClick={() => setCategory(item)}>{item}</button>)}</div>
    <div className="library-grid">{filtered.map((book, index) => <article className="library-book" key={book.id}><button className="cover-button" onClick={() => openBook(book)}><BookCover book={book}/><span className="cover-open"><Icon name="arrow" size={18}/></span></button><div className="library-book-info"><div className="book-category">{book.category.toUpperCase()} <span>·</span> {book.year}</div><h3>{book.title}</h3><div className="book-author">{book.author}</div><p>{book.note}</p><div className="book-card-foot"><span><Icon name="read" size={15}/> {book.minutes} min</span><a href={book.url} target="_blank" rel="noreferrer">Free edition <Icon name="arrow" size={13}/></a></div></div></article>)}</div>
    <div className="license-banner"><div className="license-symbol">§</div><div><b>Clear sources, open pages.</b><p>Titles in this catalogue link to Project Gutenberg’s public-domain editions. Check local terms for your location before redistributing full texts.</p></div><a href="https://www.gutenberg.org/" target="_blank" rel="noreferrer">Visit Project Gutenberg <Icon name="arrow" size={14}/></a></div>
  </div>
}

function Reader({ move, user, setAuthOpen, showToast, updateStats, prefs, setReadingPrefs, activeBook, readingPosition, setReadingPosition }) {
  const [focus, setFocus] = useState('none')
  const [showSyllables, setShowSyllables] = useState(false)
  const [selectedText, setSelectedText] = useState('')
  const [assist, setAssist] = useState(null)
  const [busy, setBusy] = useState(false)
  const [translation, setTranslation] = useState(null)
  const [targetLanguage, setTargetLanguage] = useState('Hindi')
  const [highlighted, setHighlighted] = useState([])
  const uploadedText = activeBook.id.startsWith('document-') ? (localStorage.getItem('clariv.readingText') || '') : ''
  const passage = activeBook.id === 'pride-and-prejudice' ? SAMPLE_TEXT : uploadedText ? uploadedText.slice(0, 16000).split(/\n\s*\n/).filter(Boolean).slice(0, 14) : [`The complete public-domain edition of ${activeBook.title} is available from ${activeBook.source}.`, 'Open the source edition to read the full text, or bring a passage into Clariv by uploading a page.']
  const words = useMemo(() => passage.join(' ').split(/\s+/), [passage])
  const pageProgress = Math.min(100, Math.round((readingPosition / Math.max(1, words.length)) * 100))
  const assistText = async (task, text, question = '') => {
    setBusy(true); setAssist(null)
    try { const response = await api('/api/ai/assist', { method: 'POST', body: JSON.stringify({ task, text, question }) }); setAssist({ type: task, ...(await response.json()) }) }
    catch (error) { setAssist({ type: task, error: error.message }) } finally { setBusy(false) }
  }
  const selected = () => window.getSelection()?.toString().trim()
  const captureSelection = () => { const text = selected(); if (text) setSelectedText(text) }
  const saveBookmark = async () => {
    const text = selectedText || words.slice(0, 18).join(' ')
    if (!user) { setAuthOpen(true); return }
    try { await api('/api/bookmarks', { method: 'POST', body: JSON.stringify({ book_id: activeBook.id, anchor: `word-${readingPosition}`, passage: text }) }); showToast('Passage saved to your bookmarks.') } catch (error) { showToast(error.message) }
  }
  const showMeaning = () => assistText('vocabulary', selectedText || 'acknowledged', selectedText || 'acknowledged')
  return <div className="page-enter reader-page">
    <div className="reader-topline"><button className="back-link" onClick={() => move('library')}>← Library</button><span>YOUR READING ROOM <i>·</i> {activeBook.title}</span><button className="reader-more" onClick={() => showToast('Your reading preferences are saved on this device.')}>•••</button></div>
    <div className="reader-layout"><aside className="reader-left"><div className="reader-book-meta"><BookCover book={activeBook} compact/><div><span className="mini-label">{activeBook.id.startsWith('document-') ? 'YOUR UPLOADED SOURCE' : 'A PUBLIC-DOMAIN EDITION'}</span><h2>{activeBook.title}</h2><p>{activeBook.author}</p></div></div><div className="reader-side-rule"/><div className="reader-progress-label"><span>YOUR PLACE</span><b>{pageProgress}%</b></div><div className="progress-track"><i style={{ width: `${pageProgress}%` }}/></div><div className="reader-left-spacer"/><div className="margin-note"><span className="note-mark">“</span><p>What might the first sentence ask us to believe?</p><small>A QUESTION TO CARRY</small></div>{activeBook.url && <a className="source-link" href={activeBook.url} target="_blank" rel="noreferrer">Read the source edition <Icon name="arrow" size={14}/></a>}</aside>
      <section className={`reading-column${prefs.dyslexia ? ' dyslexia-reading' : ''}${focus === 'line' ? ' line-focus' : ''}`} style={{ '--reader-size': `${prefs.fontSize}px`, '--reader-leading': prefs.spacing }}>
        <div className="chapter-heading"><span className="eyebrow">VOLUME I <i>·</i> CHAPTER I</span><h1>{activeBook.id === 'pride-and-prejudice' ? 'A first impression' : 'A passage to begin'}</h1><div className="chapter-rule"><span/><i/></div></div>
        <div className="reader-tools"><div className="reader-tool-group"><button className="reader-tool" title="Make the text smaller" onClick={() => setReadingPrefs({ fontSize: Math.max(16, prefs.fontSize - 1) })}>A−</button><button className="reader-tool" title="Make the text larger" onClick={() => setReadingPrefs({ fontSize: Math.min(30, prefs.fontSize + 1) })}>A+</button><button className={`reader-tool-label${prefs.dyslexia ? ' active' : ''}`} onClick={() => setReadingPrefs({ dyslexia: !prefs.dyslexia })}>Dyslexia mode</button></div><div className="reader-tool-group"><button className={`reader-tool-icon${focus === 'line' ? ' active' : ''}`} title="Line focus" onClick={() => setFocus(focus === 'line' ? 'none' : 'line')}><span>☰</span></button><button className={`reader-tool-icon${showSyllables ? ' active' : ''}`} title="Show word parts" onClick={() => setShowSyllables((value) => !value)}>syll</button><button className="reader-tool-icon" title="Save selected passage" onClick={saveBookmark}><Icon name="bookmark" size={16}/></button></div></div>
        <article className="reader-copy" onMouseUp={captureSelection}>{passage.map((paragraph, paragraphIndex) => { const preceding = passage.slice(0, paragraphIndex).join(' ').split(/\s+/).length; return <p key={paragraphIndex}>{paragraph.split(/\s+/).map((word, wordIndex) => { const index = preceding + wordIndex; const syllables = showSyllables ? word.replace(/([aeiouy]{2,})/gi, '$1·').replace(/([bcdfghjklmnpqrstvwxz][aeiouy])/gi, '$1·').replace(/[·.,!?;:]+$/, '') : word; return <span key={`${paragraphIndex}-${wordIndex}`} className={`reader-word${index === readingPosition ? ' current-word' : ''}${highlighted.includes(index) ? ' saved-word' : ''}`} onClick={() => setReadingPosition(index)}>{syllables}{' '}</span> })}</p> })}</article>
        <div className="reader-bottom-tools"><div>{selectedText ? <span className="selection-hint">Selection ready · {selectedText.slice(0, 36)}{selectedText.length > 36 ? '…' : ''}</span> : <span>SELECT A PHRASE TO EXPLORE IT</span>}</div><div className="reader-action-row"><button onClick={() => { const start = selectedText ? Math.max(0, words.findIndex((word) => word.includes(selectedText.split(' ')[0]))) : 0; setHighlighted((old) => [...new Set([...old, ...Array.from({ length: selectedText ? selectedText.split(' ').length : 8 }, (_, index) => start + index)])]); showToast('Passage highlighted on this device.') }}>Highlight</button><button onClick={showMeaning}>Explain a word <Icon name="arrow" size={14}/></button><button onClick={() => assistText('explain', selectedText || passage.join('\n\n'))}>Explain passage <Icon name="spark" size={14}/></button><button onClick={() => setTranslation((old) => old ? null : { loading: true })}><Icon name="translate" size={15}/> Translate</button></div></div>
        {busy && <div className="assist-panel"><div className="eyebrow">SARVAM 105B · READING COMPANION</div><p>Reading the passage…</p></div>}{assist && !busy && <div className="assist-panel"><div className="eyebrow">SARVAM 105B · {assist.type.toUpperCase()}</div>{assist.error ? <p className="form-error">{assist.error}</p> : <p className="assist-answer">{assist.answer}</p>}</div>}
        {translation && <TranslatePanel text={selectedText || passage[0]} target={targetLanguage} setTarget={setTargetLanguage} onClose={() => setTranslation(null)}/>}
        <div className="reader-page-foot"><span>— 01 —</span><button onClick={() => { setReadingPosition(Math.min(words.length - 1, readingPosition + 15)); updateStats(1) }}>Mark this page read <Icon name="arrow" size={15}/></button><span>EST. 12 MIN</span></div>
      </section></div>
    <ReadAloud showToast={showToast}/>
  </div>
}

function TranslatePanel({ text, target, setTarget, onClose }) {
  const [answer, setAnswer] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [source, setSource] = useState('English')
  const run = async (operation = 'translate') => {
    setLoading(true); setAnswer(''); setError('')
    try {
      const path = operation === 'transliterate' ? '/api/transliterate' : '/api/translate'
      const response = await api(path, { method: 'POST', body: JSON.stringify({ text: text.slice(0, operation === 'transliterate' ? 1000 : 1900), target_language: target, source_language: source, style: 'formal' }) })
      const data = await response.json(); setAnswer(data.text)
    } catch (err) { setError(err.message) } finally { setLoading(false) }
  }
  const detect = async () => {
    setLoading(true); setError('')
    try { const response = await api('/api/language/detect', { method: 'POST', body: JSON.stringify({ text: text.slice(0, 1000) }) }); const result = await response.json(); const detected = Object.entries(LANGUAGES_MAP).find(([, code]) => code === result.language_code)?.[0]; if (detected) setSource(detected); else setError(`Detected ${result.language_code || 'an unsupported language'}; choose a source language manually.`) }
    catch (err) { setError(err.message) } finally { setLoading(false) }
  }
  const canTransliterate = SPEECH_LANGUAGES.includes(source) && SPEECH_LANGUAGES.includes(target)
  return <div className="assist-panel translate-panel"><div className="translate-panel-head"><div className="eyebrow">MAYURA / SARVAM TRANSLATE · LANGUAGE TOOLS</div><button onClick={onClose}><Icon name="close" size={16}/></button></div><div className="translate-control"><span>From</span><select value={source} onChange={(event) => setSource(event.target.value)}>{LANGUAGES.map((language) => <option key={language}>{language}</option>)}</select><button className="text-link" onClick={detect} disabled={loading}>Detect language</button><span>to</span><select value={target} onChange={(event) => setTarget(event.target.value)}>{LANGUAGES.map((language) => <option key={language}>{language}</option>)}</select><button className="button-primary small-button" onClick={() => run()} disabled={loading || source === target}>{loading ? 'Working…' : 'Translate'}</button><button className="outline-button" onClick={() => run('transliterate')} disabled={loading || !canTransliterate || source === target}>Same words, new script</button></div>{answer && <p className="assist-answer translated-copy">{answer}</p>}{error && <p className="form-error">{error}</p>}</div>
}

function Debate({ user, setAuthOpen, showToast }) {
  const [messages, setMessages] = useState([])
  const [draft, setDraft] = useState('')
  const [loading, setLoading] = useState(false)
  const [evaluation, setEvaluation] = useState(null)
  const [saved, setSaved] = useState(false)
  const [passage, setPassage] = useState(SAMPLE_TEXT[0])
  const [showSource, setShowSource] = useState(false)
  const [error, setError] = useState('')
  const scrollRef = useRef(null)
  useEffect(() => { if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight }, [messages, loading])
  const send = async (text = draft) => {
    if (!text.trim() || loading) return
    const next = [...messages, { role: 'user', content: text.trim() }]
    setMessages(next); setDraft(''); setLoading(true); setError('')
    try { const response = await api('/api/debate/reply', { method: 'POST', body: JSON.stringify({ title: 'Pride and Prejudice · Opening line', author: 'Jane Austen', passage, messages: next.slice(0, -1), message: text.trim() }) }); const data = await response.json(); setMessages((old) => [...old, { role: 'assistant', content: data.answer }]) }
    catch (err) { setError(err.message) } finally { setLoading(false) }
  }
  const evaluate = async () => {
    if (messages.length < 2) { showToast('Add an argument and a response before requesting a review.'); return }
    setLoading(true); setError('');
    try { const response = await api('/api/debate/evaluate', { method: 'POST', body: JSON.stringify({ title: 'Pride and Prejudice · Opening line', passage, transcript: messages }) }); setEvaluation(await response.json()) } catch (err) { setError(err.message) } finally { setLoading(false) }
  }
  const saveSession = async () => {
    if (!user) { setAuthOpen(true); return }
    try { await api('/api/debates', { method: 'POST', body: JSON.stringify({ title: 'Pride and Prejudice · Opening line', passage, transcript: messages, evaluation: evaluation?.report || '' }) }); setSaved(true); showToast('Debate and reflection saved to your profile.') }
    catch (err) { showToast(err.message) }
  }
  return <div className="page-enter debate-page"><PageHeading eyebrow="READ CLOSELY. DISAGREE WELL." title="Debate the page" detail="Put an author’s claim under pressure. Clariv argues from the passage itself, then helps you review your reasoning." action={<span className="model-badge"><i/> Sarvam 105B <span>+ Prism review</span></span>}/>
    <div className="debate-layout"><div className="debate-source"><div className="debate-source-top"><span className="eyebrow">THE PASSAGE ON THE TABLE</span><button className={`source-toggle${showSource ? ' open' : ''}`} onClick={() => setShowSource((value) => !value)}>{showSource ? 'Hide' : 'Edit'} source</button></div><div className="source-book-line"><span className="source-initial">P</span><span><b>Pride and Prejudice</b><small>Jane Austen · 1813</small></span><span className="public-badge">PUBLIC DOMAIN</span></div><blockquote>{passage}</blockquote><button className="passage-cite" onClick={() => showToast('Passage: opening sentence, Chapter I · Project Gutenberg edition.')}>Chapter I · Opening sentence <Icon name="arrow" size={13}/></button>{showSource && <textarea className="passage-editor" value={passage} onChange={(event) => setPassage(event.target.value)} aria-label="Passage for debate"/>}<div className="source-question"><span>THE QUESTION</span><b>Does the narrator present this as a fact—or a social performance?</b></div></div>
      <section className="debate-room"><div className="debate-room-head"><div><div className="eyebrow">A FAIR ARGUMENT, GROUNDED IN TEXT</div><h2>Take a position.</h2></div><span className="debate-turn">{messages.length} {messages.length === 1 ? 'turn' : 'turns'}</span></div><div className="chat-stream" ref={scrollRef}>{messages.length === 0 ? <div className="debate-empty"><div className="debate-quill">“</div><h3>Where would you push back?</h3><p>Start with what you think the sentence is doing. Clariv will answer from the passage and flag interpretation separately from evidence.</p><div className="prompt-chips"><button onClick={() => send('The narrator sounds ironic. The claim is too sweeping to be literally true, so the confidence is part of the joke.')}>It sounds ironic to me.</button><button onClick={() => send('This sentence presents marriage as an economic and social expectation. I would challenge whether that expectation is universal or only true for this class.')}>I question the “universal” claim.</button></div></div> : messages.map((message, index) => <div key={index} className={`chat-message ${message.role}`}><span className="chat-avatar">{message.role === 'user' ? 'Y' : 'c.'}</span><div><div className="chat-author">{message.role === 'user' ? 'YOUR READING' : 'CLARIV · AUTHOR’S SIDE'}</div><p>{message.content}</p></div></div>)}{loading && <div className="chat-message assistant"><span className="chat-avatar">c.</span><div><div className="chat-author">CLARIV IS READING THE ARGUMENT</div><div className="typing-dots"><i/><i/><i/></div></div></div>}</div>{error && <div className="inline-error">{error}</div>}<form className="debate-compose" onSubmit={(event) => { event.preventDefault(); send() }}><textarea value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Make your case, question a word, or ask what the passage supports…" rows="2"/><div><span>Return to send <i>·</i> Ground claims in the page</span><button className="button-primary" disabled={!draft.trim() || loading}>Make your case <Icon name="arrow" size={15}/></button></div></form></section></div>
    <div className="debate-lower"><div className="debate-principle"><span className="principle-mark">01</span><div><b>Text first. Interpretation labelled.</b><p>Clariv is instructed to distinguish the author’s documented position from an AI reading of the passage.</p></div></div><button className="review-button" onClick={evaluate} disabled={loading}><Icon name="chart" size={17}/>{loading ? 'Reviewing…' : 'Review my reasoning'} <Icon name="arrow" size={15}/></button></div>
    {evaluation && <div className="evaluation-panel"><div className="evaluation-header"><div><div className="eyebrow">YOUR POST-READING REVIEW</div><h2>A more useful next question.</h2></div><div className="evaluation-actions"><span className="prism-pill">✳ Scored with Sarvam Prism</span><button className="outline-button" onClick={saveSession} disabled={saved}>{saved ? 'Saved to profile' : 'Save reflection'}</button></div></div><div className="evaluation-grid"><div className="evaluation-report">{evaluation.report.split(/\n(?=[A-Z][^\n]{2,45}\n|Strongest arguments|Weakest arguments|Missed opportunities|Possible fallacies|Evidence quality|A stronger next question|Overall assessment)/).filter(Boolean).map((section, index) => <p key={index}>{section}</p>)}</div><div className="score-list">{evaluation.scores ? Object.entries(evaluation.scores).map(([key, value]) => <div className="score-row" key={key}><span>{key}</span><b>{typeof value.score === 'number' ? (value.score + 1).toFixed(1) : '—'}<small> / 4</small></b><div className="score-track"><i style={{ width: `${Math.max(0, Math.min(100, ((value.score || 0) + 1) / 4 * 100))}%` }}/></div></div>) : <p className="score-empty">Prism scoring was unavailable for this review. The written reflection is still shown above.</p>}</div></div></div>}
  </div>
}

function Documents({ move, setActiveBook, setAuthOpen, user, showToast }) {
  const inputRef = useRef(null)
  const [file, setFile] = useState(null)
  const [doc, setDoc] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [assist, setAssist] = useState('')
  const [question, setQuestion] = useState('')
  const [documentLanguage, setDocumentLanguage] = useState('English')
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!doc?.id || !['processing'].includes(doc.status)) return undefined
    const timer = setInterval(() => api(`/api/documents/${doc.id}`).then((response) => response.json()).then(setDoc).catch(() => {}), 2500)
    return () => clearInterval(timer)
  }, [doc?.id, doc?.status])
  const choose = (candidate) => { if (!candidate) return; setError(''); setFile(candidate); setDoc(null); setAssist('') }
  const upload = async () => {
    if (!file) return
    if (!user) { setAuthOpen(true); return }
    setUploading(true); setError(''); setDoc(null)
    const form = new FormData(); form.append('file', file); form.append('language', LANGUAGES_MAP[documentLanguage] || 'en-IN')
    try { const response = await api('/api/documents/upload', { method: 'POST', body: form }); const created = await response.json(); setDoc(created); if (created.status === 'needs_api_key') setError(created.message) }
    catch (err) { setError(err.message) } finally { setUploading(false) }
  }
  const ask = async (kind) => {
    const text = doc?.content || ''
    if (!text) return
    setBusy(true); setAssist(kind); setAnswer('')
    try { const response = await api('/api/ai/assist', { method: 'POST', body: JSON.stringify({ task: kind, text: text.slice(0, 12000), question }) }); const data = await response.json(); setAnswer(data.answer) } catch (err) { setAnswer(err.message) } finally { setBusy(false) }
  }
  return <div className="page-enter documents-page"><PageHeading eyebrow="BRING THE PAGE INTO THE ROOM" title="Scan & study" detail="A book page, a class handout or a whole PDF. Document AI turns it into text you can question and keep." action={<span className="document-limit">PDF UP TO 500 PAGES</span>}/>
    <div className="upload-workspace"><div className="upload-main"><div className={`drop-zone${dragging ? ' dragging' : ''}${file ? ' has-file' : ''}`} onDragOver={(event) => { event.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={(event) => { event.preventDefault(); setDragging(false); choose(event.dataTransfer.files?.[0]) }}><input ref={inputRef} type="file" accept=".pdf,.png,.jpg,.jpeg,.tif,.tiff,application/pdf,image/*" onChange={(event) => choose(event.target.files?.[0])}/><div className="upload-illustration"><span/><span/><span/><i><Icon name="scan" size={24}/></i></div><h2>{file ? file.name : 'Bring a page into focus.'}</h2><p>{file ? `${(file.size / 1024 / 1024).toFixed(2)} MB · ${file.type || 'Document'}` : 'Drop a PDF, photograph or scan here, or choose a file from your device.'}</p><div className="upload-actions"><button className="button-primary" onClick={() => file ? upload() : inputRef.current?.click()} disabled={uploading}>{uploading ? 'Sending to Document AI…' : file ? 'Process this document' : 'Choose a document'} <Icon name="arrow" size={15}/></button>{file && <button className="button-quiet" onClick={() => { setFile(null); setDoc(null) }}>Clear selection</button>}</div><label className="upload-language">Document language <select value={documentLanguage} onChange={(event) => setDocumentLanguage(event.target.value)}>{LANGUAGES.map((item) => <option key={item}>{item}</option>)}</select></label><div className="upload-formats">PDF · PNG · JPG · TIFF <span>Up to 100 MB per file</span></div></div>
      {doc && <div className={`processing-card ${doc.status}`}><div className="processing-icon">{doc.status === 'completed' ? <Icon name="check"/> : doc.status === 'failed' ? <Icon name="close"/> : <span className="loader-ring"/>}</div><div className="processing-copy"><div className="eyebrow">{doc.status === 'completed' ? 'READY TO READ' : doc.status === 'failed' ? 'PROCESSING STOPPED' : doc.status === 'needs_api_key' ? 'SETUP NEEDED' : 'DOCUMENT AI · ASYNC JOB'}</div><h3>{doc.filename}</h3><p>{doc.status === 'completed' ? `${doc.pages} source pages · extraction is ready` : doc.status === 'processing' ? `Reading page structure · ${doc.completed_pages || 0} of ${doc.pages} pages complete` : doc.error || doc.message}</p>{doc.status === 'processing' && <div className="progress-track"><i style={{ width: `${Math.max(5, (doc.completed_pages || 0) / doc.pages * 100)}%` }}/></div>}{doc.status === 'completed' && <div className="processing-actions"><button onClick={() => { setAssist('preview'); setAnswer(doc.content.slice(0, 700)) }}>Preview extracted text</button><button onClick={() => { localStorage.setItem('clariv.readingText', doc.content); setActiveBook({ id: `document-${doc.id}`, title: doc.filename.replace(/\.[^.]+$/, ''), author: 'Your document', year: `${doc.pages} pages`, category: 'Uploaded', cover: 'moss' }); move('reader') }}>Open reading workspace <Icon name="arrow" size={14}/></button></div>}</div></div>}
      {error && <div className="inline-error document-error">{error}</div>}
      {doc?.status === 'completed' && <div className="document-study"><div className="document-study-header"><div><div className="eyebrow">YOUR SOURCE, PRESERVED</div><h2>Ask a better question.</h2></div><span>Page anchors retained in extraction</span></div><div className="document-question"><textarea placeholder="What would you like to understand?" value={question} onChange={(event) => setQuestion(event.target.value)} rows="2"/><div><button onClick={() => ask('simplify')}>Simplify this reading</button><button className="button-primary" onClick={() => ask('question')} disabled={!question.trim() || busy}>{busy ? 'Thinking…' : 'Ask Sarvam 105B'} <Icon name="arrow" size={14}/></button></div></div>{answer && <div className="document-answer"><div className="eyebrow">{assist === 'preview' ? 'EXTRACTED SOURCE TEXT' : `SARVAM 105B · ${assist}`}</div><p>{answer}</p></div>}</div>}</div>
      <aside className="upload-rail"><div className="rail-title"><div><div className="eyebrow">FROM PAPER TO PRACTICE</div><h3>A page can do more.</h3></div></div><ol className="upload-steps"><li className="complete"><i>01</i><div><b>Scan a source</b><p>Choose a photograph, scan or PDF from your own library.</p></div></li><li className="complete"><i>02</i><div><b>Keep its place</b><p>Extracted text keeps the original page ranges close by.</p></div></li><li><i>03</i><div><b>Work an idea</b><p>Simplify a hard paragraph or ask a question of the page.</p></div></li></ol><div className="doc-ai-status"><span className={`status-signal${doc?.status === 'completed' ? ' ready' : ''}`}/><div><b>Document AI</b><small>{doc?.status === 'processing' ? 'A background job is running' : 'Async extraction · Sarvam Vision'}</small></div></div><div className="upload-privacy">Your original file stays in Clariv’s local upload store. Configure durable private object storage before deploying to a team.</div></aside></div>
  </div>
}

function Listen({ showToast }) {
  const [text, setText] = useState(SAMPLE_TEXT.join(' '))
  const [language, setLanguage] = useState('English')
  const [speaker, setSpeaker] = useState('ishita')
  const [pace, setPace] = useState(1)
  const [audioUrl, setAudioUrl] = useState('')
  const [playing, setPlaying] = useState(false)
  const [loading, setLoading] = useState(false)
  const [currentWord, setCurrentWord] = useState(0)
  const [error, setError] = useState('')
  const audioRef = useRef(null)
  const tokens = useMemo(() => text.trim().split(/\s+/).filter(Boolean), [text])
  const createAudio = async () => {
    if (!text.trim()) return
    setLoading(true); setError('')
    try { const response = await api('/api/audio/speech', { method: 'POST', body: JSON.stringify({ text: text.slice(0, 2500), language, speaker, pace }) }); const blob = await response.blob(); const url = URL.createObjectURL(blob); setAudioUrl((old) => { if (old) URL.revokeObjectURL(old); return url }); setTimeout(() => { if (audioRef.current) { audioRef.current.playbackRate = pace; audioRef.current.play().then(() => setPlaying(true)).catch(() => {}) } }, 80) }
    catch (err) { setError(err.message) } finally { setLoading(false) }
  }
  const progress = () => { const audio = audioRef.current; if (!audio || !audio.duration) return; const weights = tokens.map((word) => word.length + (/[,.!?;:]$/.test(word) ? 4 : 0)); const total = weights.reduce((sum, value) => sum + value, 0); const elapsed = audio.currentTime / audio.duration * total; let cursor = 0; const index = weights.findIndex((weight) => { cursor += weight; return cursor >= elapsed }); setCurrentWord(Math.max(0, Math.min(tokens.length - 1, index))) }
  const toggle = () => { const audio = audioRef.current; if (!audio) return; if (audio.paused) audio.play().then(() => setPlaying(true)); else { audio.pause(); setPlaying(false) } }
  useEffect(() => () => { if (audioUrl) URL.revokeObjectURL(audioUrl) }, [audioUrl])
  return <div className="page-enter listen-page"><PageHeading eyebrow="HEAR THE SENTENCE. KEEP YOUR PLACE." title="Listen & follow" detail="Bulbul reads a passage aloud while Clariv follows the words on the page. Choose a voice and speaking pace that feels comfortable." action={<span className="model-badge"><i/> Bulbul</span>}/>
    <div className="listen-layout"><section className="listen-stage"><div className="listen-stage-top"><span className="eyebrow">READING IN COMPANY</span><span className="stage-wave"><i/><i/><i/><i/><i/><i/><i/></span></div><div className="listen-text" aria-live="polite">{tokens.map((word, index) => <span key={index} className={currentWord === index && playing ? 'spoken-current' : ''}>{word}{' '}</span>)}</div><div className="audio-player"><button className="round-play" onClick={audioUrl ? toggle : createAudio} disabled={loading} aria-label={playing ? 'Pause narration' : 'Play narration'}>{loading ? <span className="loader-ring light"/> : <Icon name={playing ? 'pause' : 'play'} size={19}/>}</button><div className="player-body"><div className="player-track"><i style={{ width: `${audioRef.current?.duration ? audioRef.current.currentTime / audioRef.current.duration * 100 : 0}%` }}/></div><div className="player-subline"><span>{playing ? 'Estimated word follow' : audioUrl ? 'Narration ready' : 'Ready when you are'}</span><span>{pace.toFixed(2)}×</span></div></div><button className="player-action" onClick={createAudio} disabled={loading}>{audioUrl ? 'Start over' : 'Make narration'} <Icon name="arrow" size={14}/></button><audio ref={audioRef} src={audioUrl || undefined} onTimeUpdate={progress} onEnded={() => setPlaying(false)} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}/></div>{error && <div className="inline-error">{error}</div>}</section>
      <aside className="listen-controls"><div className="eyebrow">MAKE IT YOURS</div><label>Voice<select value={speaker} onChange={(event) => setSpeaker(event.target.value)}><option value="ishita">Ishita · gentle</option><option value="shubh">Shubh · clear</option></select></label><label>Language<select value={language} onChange={(event) => { setLanguage(event.target.value); setAudioUrl('') }}>{SPEECH_LANGUAGES.map((item) => <option key={item}>{item}</option>)}</select></label><div className="pace-control"><div><span>Speaking pace</span><b>{pace.toFixed(2)}×</b></div><input aria-label="Speaking pace" type="range" min="0.65" max="1.4" step="0.05" value={pace} onChange={(event) => setPace(Number(event.target.value))}/><div className="range-captions"><span>Slower</span><span>Natural</span><span>Quicker</span></div></div><div className="voice-credit"><span className="voice-icon"><Icon name="audio"/></span><span><b>Natural speech by Bulbul</b><small>Speech is generated on request, not simulated in the browser.</small></span></div></aside></div>
    <section className="listen-input"><div><div className="eyebrow">CHOOSE WHAT TO HEAR</div><h2>Bring in a passage.</h2><p>Paste a short excerpt here, or start with today’s opening sentence.</p></div><textarea value={text} onChange={(event) => { setText(event.target.value); setAudioUrl('') }} rows="5" aria-label="Text to narrate"/><div className="listen-input-foot"><span>{text.length} / 2,500 characters · word follow is estimated from audio duration</span><button className="text-link" onClick={() => { setText(SAMPLE_TEXT.join(' ')); setAudioUrl(''); showToast('Restored the public-domain sample passage.') }}>Restore sample <Icon name="arrow" size={14}/></button></div></section>
  </div>
}

function alignWords(passageWords, spokenWords) {
  const norm = (value) => value.toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
  const m = passageWords.length, n = spokenWords.length
  const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1))
  for (let i = 1; i <= m; i += 1) for (let j = 1; j <= n; j += 1) dp[i][j] = norm(passageWords[i - 1]) === norm(spokenWords[j - 1].text) ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1])
  const aligned = new Map(); let i = m; let j = n
  while (i && j) { if (norm(passageWords[i - 1]) === norm(spokenWords[j - 1].text)) { aligned.set(i - 1, { ...spokenWords[j - 1], status: 'matched' }); i -= 1; j -= 1 } else if (dp[i - 1][j] >= dp[i][j - 1]) i -= 1; else j -= 1 }
  return { aligned, ratio: m ? aligned.size / m : 0 }
}

function ReadAloud({ showToast }) {
  const [recording, setRecording] = useState(false)
  const [busy, setBusy] = useState(false)
  const [transcript, setTranscript] = useState(null)
  const [liveTranscript, setLiveTranscript] = useState('')
  const [error, setError] = useState('')
  const [audioUrl, setAudioUrl] = useState('')
  const [time, setTime] = useState(0)
  const recorderRef = useRef(null)
  const recognitionRef = useRef(null)
  const recordTimerRef = useRef(null)
  const chunksRef = useRef([])
  const streamRef = useRef(null)
  const audioRef = useRef(null)
  const words = useMemo(() => SAMPLE_TEXT.join(' ').split(/\s+/), [])
  const aligned = useMemo(() => transcript ? alignWords(words, transcript.words?.length ? transcript.words : transcript.transcript.split(/\s+/).map((word) => ({ text: word, start: 0, end: 0 }))) : null, [words, transcript])
  const liveAligned = useMemo(() => liveTranscript ? alignWords(words, liveTranscript.split(/\s+/).map((word) => ({ text: word, start: 0, end: 0 }))) : null, [words, liveTranscript])
  const liveCurrent = liveAligned?.aligned?.size ? Math.max(...liveAligned.aligned.keys()) : null
  const begin = async () => {
    setError(''); setTranscript(null); setLiveTranscript(''); setAudioUrl('')
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { setError('This browser does not support audio recording. Try a recent version of Chrome, Edge or Firefox.'); return }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true }); streamRef.current = stream
      const media = new MediaRecorder(stream); chunksRef.current = []; recorderRef.current = media
      const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
      if (SpeechRecognition) {
        const recognition = new SpeechRecognition()
        recognition.continuous = true; recognition.interimResults = true; recognition.lang = 'en-IN'
        recognition.onresult = (event) => setLiveTranscript(Array.from(event.results).map((result) => result[0]?.transcript || '').join(' ').trim())
        recognition.onerror = () => {}
        recognitionRef.current = recognition
        try { recognition.start() } catch { /* Saaras still checks the recorded clip after capture. */ }
      }
      media.ondataavailable = (event) => { if (event.data.size) chunksRef.current.push(event.data) }
      media.onstop = async () => {
        clearTimeout(recordTimerRef.current)
        try { recognitionRef.current?.stop() } catch { /* Recognition may already be stopped. */ }
        const blob = new Blob(chunksRef.current, { type: media.mimeType || 'audio/webm' }); setAudioUrl(URL.createObjectURL(blob)); stream.getTracks().forEach((track) => track.stop()); setBusy(true)
        try { const form = new FormData(); form.append('file', blob, 'reading.webm'); const response = await api('/api/audio/transcribe', { method: 'POST', body: form }); setTranscript(await response.json()) }
        catch (err) { setError(err.message) } finally { setBusy(false) }
      }
      media.start(); setRecording(true)
      recordTimerRef.current = setTimeout(() => { if (media.state === 'recording') { try { recognitionRef.current?.stop() } catch { /* Recognition may already be stopped. */ } media.stop(); setRecording(false) } }, 28000)
    } catch { setError('Allow microphone access to practise reading aloud.') }
  }
  const stop = () => { clearTimeout(recordTimerRef.current); try { recognitionRef.current?.stop() } catch { /* Recognition may already be stopped. */ } if (recorderRef.current?.state === 'recording') recorderRef.current.stop(); setRecording(false) }
  useEffect(() => () => { clearTimeout(recordTimerRef.current); streamRef.current?.getTracks().forEach((track) => track.stop()); if (audioUrl) URL.revokeObjectURL(audioUrl) }, [audioUrl])
  const visibleCurrent = aligned?.aligned ? [...aligned.aligned.entries()].find(([, spoken]) => time >= spoken.start && time <= spoken.end)?.[0] : null
  let wordCursor = 0
  return <section className="practice-card">
    <div className="practice-head"><div><div className="eyebrow">SAARAS · READ-ALOUD PRACTICE</div><h2>Let your voice find the line.</h2><p>Read for up to 28 seconds. Live word focus is available in browsers with speech recognition; Saaras v4 checks the saved clip and provides word timestamps after you stop.</p></div><span className={`mic-status${recording ? ' active' : ''}`}><i/>{recording ? 'Recording' : busy ? 'Checking your reading' : 'Ready'}</span></div>
    <div className="practice-text">{SAMPLE_TEXT.map((paragraph, pIndex) => { const paragraphWords = paragraph.split(/\s+/); const start = wordCursor; wordCursor += paragraphWords.length; return <p key={pIndex}>{paragraphWords.map((word, index) => { const globalIndex = start + index; const state = aligned?.aligned.has(globalIndex) || liveAligned?.aligned.has(globalIndex) ? 'matched' : transcript ? 'unmatched' : ''; const current = visibleCurrent === globalIndex || (recording && liveCurrent === globalIndex) ? ' spoken-current' : ''; return <span key={index} className={`${state}${current}`}>{word}{' '}</span> })}</p> })}</div>
    <div className="practice-actions"><button className={`record-button${recording ? ' recording' : ''}`} onClick={recording ? stop : begin} disabled={busy}><Icon name={recording ? 'pause' : 'mic'} size={17}/>{recording ? 'Stop reading' : 'Record my reading'}{recording && <span className="record-dot"/>}</button><span className="practice-hint">{recording ? 'Finish any time · max 28 seconds' : busy ? 'Saaras is checking the words…' : 'Saaras v4 verifies your reading after capture'}</span>{audioUrl && <audio ref={audioRef} className="practice-audio" controls src={audioUrl} onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}/>}</div>
    {error && <div className="inline-error">{error}</div>}
    {liveTranscript && recording && <div className="live-transcript"><span className="live-dot"/> {liveTranscript}</div>}
    {transcript && <div className="transcript-result"><div><span className="eyebrow">SAARAS TRANSCRIPT · {transcript.language_code || 'LANGUAGE DETECTED'}</span><p>“{transcript.transcript || 'No speech was detected.'}”</p></div><div className="match-stat"><b>{Math.round((aligned?.ratio || 0) * 100)}<small>%</small></b><span>words matched</span></div></div>}
    <div className="match-legend"><span><i className="legend-match"/>Recognised in the passage</span><span><i className="legend-unmatched"/>Not heard in this recording</span></div>
  </section>
}

function StoryStudio({ user, setAuthOpen, showToast }) {
  const [idea, setIdea] = useState('A cartographer discovers a blank island on a map that is otherwise centuries old.')
  const [characters, setCharacters] = useState('A retired lighthouse keeper and a curious child')
  const [genre, setGenre] = useState('Literary fiction')
  const [story, setStory] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [instruction, setInstruction] = useState('Create an opening chapter')
  const generate = async () => { setLoading(true); setError(''); try { const response = await api('/api/stories/generate', { method: 'POST', body: JSON.stringify({ idea, characters, genre, instruction }) }); setStory(await response.json()) } catch (err) { setError(err.message) } finally { setLoading(false) } }
  const save = async () => { if (!story) return; if (!user) { setAuthOpen(true); return } try { await api('/api/stories', { method: 'POST', body: JSON.stringify({ idea, genre, content: story.content }) }); showToast('Story saved to your private shelf.') } catch (err) { showToast(err.message) } }
  return <div className="page-enter story-page"><PageHeading eyebrow="A FIRST PAGE CAN BEGIN ANYWHERE" title="Story studio" detail="Give a few ideas some room. Shape the characters, choose a direction and build a story one chapter at a time." action={<span className="model-badge"><i/> Sarvam 105B</span>}/><div className="story-layout"><section className="story-prompt"><div className="eyebrow">THE SEEDS OF A STORY</div><label>A place, a question or a small idea<textarea value={idea} onChange={(event) => setIdea(event.target.value)} rows="4"/></label><label>Characters<textarea value={characters} onChange={(event) => setCharacters(event.target.value)} rows="2"/></label><label>Genre<select value={genre} onChange={(event) => setGenre(event.target.value)}>{['Literary fiction', 'Fantasy', 'Mystery', 'Science fiction', 'Historical fiction', 'Adventure', 'Fable'].map((item) => <option key={item}>{item}</option>)}</select></label><label>What should happen next?<select value={instruction} onChange={(event) => setInstruction(event.target.value)}><option>Create an opening chapter</option><option>Continue the story</option><option>Write an alternative ending</option><option>Deepen a character’s choice</option></select></label><button className="button-primary full-button" onClick={generate} disabled={loading || !idea.trim()}>{loading ? 'Writing a first page…' : story ? 'Write the next chapter' : 'Begin the story'} <Icon name="arrow" size={16}/></button>{error && <div className="form-error">{error}</div>}<div className="story-prompt-note"><span>✳</span> Every story starts as a draft. Keep what feels like yours; rewrite what doesn’t.</div></section><section className="story-page-preview"><div className="story-paper-head"><span>CLARIV STORY STUDIO</span><span>NEW DRAFT · {genre.toUpperCase()}</span></div>{story ? <><div className="story-draft-label">YOUR STORY, IN PROGRESS</div><h2>{story.title.replace(/^#+\s*/, '')}</h2><div className="story-prose">{story.content.split('\n').filter(Boolean).map((paragraph, index) => <p key={index}>{paragraph.replace(/^#+\s*/, '')}</p>)}</div><div className="story-draft-actions"><button onClick={save}><Icon name="bookmark" size={15}/> Save to my shelf</button><button onClick={() => { setInstruction('Write an alternative ending'); generate() }}>Try another ending <Icon name="arrow" size={14}/></button></div></> : <div className="story-empty"><div className="story-big-quote">“</div><div className="eyebrow">A BLANK PAGE, WITH POSSIBILITY</div><h2>A map with one<br/>quiet mystery.</h2><p>Start with a few characters, a place or a question. Sarvam 105B can help you find the next sentence.</p><div className="story-line"/><small>YOUR NEXT CHAPTER STARTS HERE</small></div>}</section></div></div>
}

function Insights({ stats, move }) {
  const recent = getRecentDays(stats.days)
  const bars = recent.map((day) => day.value)
  const weeklyMinutes = bars.reduce((sum, value) => sum + value, 0)
  const peak = Math.max(...bars)
  const peakDay = recent[bars.indexOf(peak)]?.day || 'this week'
  const readingDays = bars.filter((value) => value > 0).length
  const level = Math.floor(stats.xp / 250) + 1
  const levelProgress = (stats.xp % 250) / 2.5
  return <div className="page-enter insights-page">
    <PageHeading eyebrow="THE WORK YOU’VE PUT IN" title="Your reading, over time" detail="A record of the time you gave to ideas, and the small habits that make them easier to remember." action={<span className="document-limit">THIS WEEK · LOCAL + ACCOUNT ACTIVITY</span>}/>
    <div className="insight-stats"><div><span className="eyebrow">READING TIME</span><b>{weeklyMinutes}<small> min</small></b><span className="stat-caption">This week</span></div><div><span className="eyebrow">YOUR STREAK</span><b>{stats.streak}<small> days</small></b><span className="stat-caption">Current run</span></div><div><span className="eyebrow">EXPERIENCE POINTS</span><b>{stats.xp}<small> XP</small></b><span className="stat-caption">Level {level} · Curious mind</span></div><div><span className="eyebrow">READING DAYS</span><b>{readingDays}<small> / 7</small></b><span className="stat-caption">Days with a reading session</span></div></div>
    <div className="insights-grid"><section className="reading-chart-card"><div className="section-title-row"><div><div className="eyebrow">DAILY READING MINUTES</div><h2>Show up, then see.</h2></div><span className="chart-legend"><i/> Minutes read</span></div><div className="large-chart"><div className="chart-guides"><span>60m</span><span>40m</span><span>20m</span><span>0</span></div><div className="large-chart-bars">{bars.map((height, index) => <div key={recent[index].day + index} className="large-chart-col"><div className={`large-chart-bar${height === peak && height > 0 ? ' peak' : ''}`} style={{ height: `${height ? Math.max(5, Math.min(100, height / 60 * 100)) : 3}%` }}><span>{height}</span></div><small>{recent[index].day}</small></div>)}</div></div><p className="chart-note">{peak ? <>Your longest reading day this week was <b>{peak} minutes on {peakDay}.</b></> : 'Your daily reading time will build here as you read.'}</p></section>
      <section className="remember-card"><div className="eyebrow">REMEMBER MORE OF WHAT YOU READ</div><h2>Return to the idea<br/>before it drifts.</h2><p>One small retrieval question gives a new idea somewhere to settle.</p><div className="remember-question"><span>FROM YOUR CURRENT BOOK</span><b>What does Austen make feel “universal” in the opening line?</b><button onClick={() => move('debate')}>Think it through <Icon name="arrow" size={14}/></button></div></section></div>
    <div className="milestone-row"><div><div className="eyebrow">YOUR NEXT MILESTONE</div><h2>A thoughtful weekly rhythm.</h2><p>Try a 20-minute reading session on {Math.max(0, 3 - readingDays)} more {readingDays === 2 ? 'day' : 'days'} this week.</p></div><div className="milestone-steps">{Array.from({ length: 3 }, (_, index) => <span key={index} className={index < Math.min(3, readingDays) ? 'milestone-done' : 'milestone-today'}>{index < readingDays ? <Icon name="check" size={15}/> : index + 1}</span>)}<span>{Math.min(readingDays, 3)} of 3 days</span></div></div>
    <div className="profile-grid"><div><span className="eyebrow">LEVEL {level} · CURIOUS MIND</span><h3>{stats.xp % 250} / 250 XP to the next level</h3><div className="level-track"><i style={{ width: `${levelProgress}%` }}/></div></div><div><span className="eyebrow">SMALL REMINDER</span><h3>Reading, then recalling.</h3><p>A sentence in your own words can give a new idea a second way back.</p></div></div>
  </div>
}

function Profile({ user, setAuthOpen, stats, move }) {
  const [saved, setSaved] = useState({ stories: [], bookmarks: [], debates: [] })
  const [savedLoading, setSavedLoading] = useState(false)
  useEffect(() => {
    if (!user) { setSaved({ stories: [], bookmarks: [], debates: [] }); return undefined }
    let active = true
    setSavedLoading(true)
    Promise.all(['/api/stories', '/api/bookmarks', '/api/debates'].map((path) => api(path).then((response) => response.json())))
      .then(([stories, bookmarks, debates]) => { if (active) setSaved({ stories: stories.stories || [], bookmarks: bookmarks.bookmarks || [], debates: debates.debates || [] }) })
      .catch(() => { if (active) setSaved({ stories: [], bookmarks: [], debates: [] }) })
      .finally(() => { if (active) setSavedLoading(false) })
    return () => { active = false }
  }, [user?.id])
  const level = Math.floor(stats.xp / 250) + 1
  const items = [
    ...saved.stories.map((item) => ({ id: item.id, kind: 'Story', title: item.title, meta: `${item.genre} · ${new Date(item.created_at).toLocaleDateString()}`, date: item.created_at, body: item.content })),
    ...saved.bookmarks.map((item) => ({ id: item.id, kind: 'Passage', title: item.book_id.replaceAll('-', ' '), meta: `Saved passage · ${new Date(item.created_at).toLocaleDateString()}`, date: item.created_at, body: item.passage })),
    ...saved.debates.map((item) => ({ id: item.id, kind: 'Debate', title: item.title, meta: `Reading debate · ${new Date(item.created_at).toLocaleDateString()}`, date: item.created_at, body: item.evaluation || item.transcript?.map((turn) => `${turn.role}: ${turn.content}`).join('\n\n') || item.passage })),
  ].sort((a, b) => new Date(b.date) - new Date(a.date))
  return <div className="page-enter profile-page"><PageHeading eyebrow="A LITTLE ABOUT YOUR READING LIFE" title="Your profile" detail="Your shelves, habits and small notes to self live together here." action={!user && <button className="button-primary" onClick={() => setAuthOpen(true)}>Create an account <Icon name="arrow" size={15}/></button>}/><section className="profile-card"><div className="profile-large-avatar">{user?.name?.slice(0, 1).toUpperCase() || 'R'}</div><div><div className="eyebrow">CLARIV READER</div><h2>{user?.name || 'Reader'}</h2><p>{user?.email || 'Sign in to sync your bookshelf and reading notes.'}</p></div><button className="button-quiet" onClick={() => move('settings')}>Preferences <Icon name="arrow" size={15}/></button></section><div className="profile-grid"><div><span className="eyebrow">CURRENT LEVEL</span><h3>Level {level} · Curious mind</h3><div className="level-track"><i style={{ width: `${(stats.xp % 250) / 2.5}%` }}/></div><small>{250 - stats.xp % 250} XP to the next level</small></div><div><span className="eyebrow">YOUR READING STYLE</span><h3>A style of your own</h3><p>Build a reading rhythm and leave notes on the ideas you want to remember.</p></div></div><section className="profile-saved"><div className="section-title-row"><div><div className="eyebrow">YOUR PRIVATE SHELF</div><h2>Saved for later</h2></div><span>{saved.stories.length} stories · {saved.bookmarks.length} passages · {saved.debates.length} debates</span></div>{!user ? <div className="profile-saved-empty"><p>Sign in to save stories, passages and debate notes to your account.</p><button className="text-link" onClick={() => setAuthOpen(true)}>Sign in to your shelf <Icon name="arrow" size={14}/></button></div> : savedLoading ? <div className="profile-saved-empty">Loading your saved work…</div> : items.length ? <div className="profile-saved-list">{items.map((item) => <details key={`${item.kind}-${item.id}`} className="profile-saved-item"><summary><span className="saved-kind">{item.kind}</span><span className="saved-title">{item.title}</span><span className="saved-meta">{item.meta}</span><Icon name="arrow" size={14}/></summary><div className="saved-content">{item.body}</div></details>)}</div> : <div className="profile-saved-empty"><p>Your saved stories, passages and debate notes will appear here.</p><button className="text-link" onClick={() => move('story')}>Start a story <Icon name="arrow" size={14}/></button></div>}</section></div>
}

function Settings({ prefs, setReadingPrefs, user, signOut, setAuthOpen, showToast }) {
  const [theme, setTheme] = useState(localStorage.getItem('clariv.theme') || 'paper')
  const changeTheme = (value) => { setTheme(value); localStorage.setItem('clariv.theme', value); document.documentElement.dataset.theme = value }
  return <div className="page-enter settings-page"><PageHeading eyebrow="SHAPE A SPACE THAT WORKS FOR YOU" title="Preferences" detail="Make the page feel easier on your eyes and more comfortable to stay with."/><div className="settings-layout"><section className="settings-section"><div className="settings-title"><span className="setting-index">01</span><div><h2>Reading appearance</h2><p>Adjust text and contrast for the way you read.</p></div></div><div className="setting-row"><div><b>Reading font</b><small>Choose a clear, comfortable typeface.</small></div><div className="segmented-control"><button className={!prefs.dyslexia ? 'selected' : ''} onClick={() => setReadingPrefs({ dyslexia: false })}>Book serif</button><button className={prefs.dyslexia ? 'selected' : ''} onClick={() => setReadingPrefs({ dyslexia: true })}>Open sans</button></div></div><div className="setting-row"><div><b>Text size</b><small>Currently {prefs.fontSize} px in the reading room.</small></div><div className="size-adjust"><button onClick={() => setReadingPrefs({ fontSize: Math.max(16, prefs.fontSize - 1) })}>A−</button><span>{prefs.fontSize}</span><button onClick={() => setReadingPrefs({ fontSize: Math.min(30, prefs.fontSize + 1) })}>A+</button></div></div><div className="setting-row"><div><b>Line spacing</b><small>Give longer passages more breathing room.</small></div><input aria-label="Line spacing" className="setting-range" type="range" min="1.4" max="2.2" step="0.05" value={prefs.spacing} onChange={(event) => setReadingPrefs({ spacing: Number(event.target.value) })}/></div><div className="setting-row"><div><b>Page tone</b><small>Pick a gentle background or a higher contrast.</small></div><div className="theme-options">{[['paper','Paper'],['cream','Warm'],['contrast','Contrast']].map(([value, label]) => <button key={value} className={`${value}${theme === value ? ' chosen' : ''}`} onClick={() => changeTheme(value)}>{label}</button>)}</div></div></section><section className="settings-section"><div className="settings-title"><span className="setting-index">02</span><div><h2>Your account & data</h2><p>Keep track of where notes and reading history are saved.</p></div></div><div className="account-setting"><div><b>{user?.email || 'Local reading space'}</b><small>{user ? 'Your account syncs saved notes and progress to the Clariv API.' : 'Sign in to sync bookmarks, stories and reading progress.'}</small></div>{user ? <button className="outline-button" onClick={signOut}>Sign out</button> : <button className="outline-button" onClick={() => setAuthOpen(true)}>Sign in</button>}</div><div className="account-setting"><div><b>AI features</b><small>Powered by Sarvam 105B, Bulbul, Saaras, Mayura, Document AI and Prism.</small></div><span className="secure-label">Server-side key only</span></div><div className="account-setting"><div><b>Clear local preferences</b><small>Reset reading appearance, focus and local session stats on this device.</small></div><button className="outline-button" onClick={() => { localStorage.removeItem(PREF_KEY); showToast('Reading appearance reset. Reload the page to return to default.') }}>Reset preferences</button></div></section></div></div>
}

export default App
