import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  BarChart3, Bookmark, Cloud, LayoutDashboard, LogOut, Settings,
  ShieldCheck, Users, Wallet, X,
} from 'lucide-react'
import { getSupabase, isSupabaseConfigured } from './lib/supabase'
import { Avatar, Skeleton } from './components/ui'

const Overview = lazy(() => import('./pages/Overview'))
const Members = lazy(() => import('./pages/Members'))
const Flagged = lazy(() => import('./pages/Flagged'))
const Data = lazy(() => import('./pages/Data'))
const Budgets = lazy(() => import('./pages/Budgets'))
const AdminSettings = lazy(() => import('./pages/Settings'))

const navigation = [
  { title: 'Overview', icon: LayoutDashboard, page: Overview },
  { title: 'Members', icon: Users, page: Members },
  { title: 'Flagged items', icon: Bookmark, page: Flagged },
  { title: 'Data & reports', icon: Cloud, page: Data },
  { title: 'Budgets', icon: Wallet, page: Budgets },
  { title: 'Settings', icon: Settings, page: AdminSettings },
]

function Toasts({ items, dismiss }) {
  return (
    <div className="fixed right-4 top-4 z-[70] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2" aria-live="polite">
      {items.map((toast) => (
        <motion.div
          key={toast.id}
          initial={{ opacity: 0, x: 16 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 12 }}
          role={toast.type === 'error' ? 'alert' : 'status'}
          className={`flex items-start gap-3 rounded-2xl border bg-white p-4 shadow-xl ${
            toast.type === 'error' ? 'border-rose-200 text-rose-800' : 'border-violet-100 text-ink'
          }`}
        >
          <span className="flex-1 text-sm">{toast.message}</span>
          <button type="button" aria-label="Dismiss notification" onClick={() => dismiss(toast.id)} className="rounded-lg p-1 text-muted hover:bg-violet-50"><X size={15} /></button>
        </motion.div>
      ))}
    </div>
  )
}

function AuthPanel({ state, onLogin, onReturnToLogin, message }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (event) => {
    event.preventDefault()
    setBusy(true)
    try {
      await onLogin(email, password)
    } finally {
      setBusy(false)
    }
  }

  const configured = isSupabaseConfigured
  const denied = state === 'denied'
  return (
    <main className="grid min-h-screen place-items-center px-4 py-10">
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md rounded-3xl border border-white/90 bg-white/80 p-8 shadow-soft backdrop-blur-xl"
      >
        <div className="mb-6 grid h-12 w-12 place-items-center rounded-2xl bg-violet-100 text-violet-600"><ShieldCheck size={23} /></div>
        <p className="text-xs font-semibold uppercase tracking-[.18em] text-violet-500">ML Smart Expense</p>
        <h1 className="mt-2 text-2xl font-semibold text-ink">{configured ? (state === 'loading' ? 'Checking session…' : denied ? 'Access denied' : 'Admin sign in') : 'Configuration needed'}</h1>
        <p className="mt-2 text-sm leading-6 text-muted">
          {!configured
            ? 'Set the Vite Supabase URL and anon key in admin/.env.local, then restart the dev server.'
            : state === 'loading'
              ? 'Verifying administrator access.'
            : denied
              ? 'This account does not have administrator access. You have been signed out.'
              : 'Sign in with an administrator account to review expense activity.'}
        </p>
        {configured && state !== 'loading' && !denied && (
          <form onSubmit={submit} className="mt-6 space-y-4">
            <label className="form-label">Email
              <input autoComplete="username" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} className="input-control" />
            </label>
            <label className="form-label">Password
              <input autoComplete="current-password" type="password" required value={password} onChange={(event) => setPassword(event.target.value)} className="input-control" />
            </label>
            {message && <p role="alert" className="rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{message}</p>}
            <button type="submit" disabled={busy} className="button-primary w-full disabled:opacity-60">{busy ? 'Signing in…' : 'Sign in securely'}</button>
          </form>
        )}
        {configured && denied && <button type="button" onClick={onReturnToLogin} className="button-secondary mt-6 w-full">Return to sign in</button>}
      </motion.section>
    </main>
  )
}

export default function App() {
  const [authState, setAuthState] = useState(isSupabaseConfigured ? 'loading' : 'config')
  const [authMessage, setAuthMessage] = useState('')
  const [activePage, setActivePage] = useState('Overview')
  const [toasts, setToasts] = useState([])
  const [identity, setIdentity] = useState(null)
  const [lastUpdated, setLastUpdated] = useState(() => new Date())
  const deniedRef = useRef(false)

  const notify = useCallback((message, type = 'success') => {
    const id = `${Date.now()}-${Math.random()}`
    setToasts((current) => [...current, { id, message, type }])
    window.setTimeout(() => setToasts((current) => current.filter((item) => item.id !== id)), 4500)
  }, [])
  const dismiss = useCallback((id) => setToasts((current) => current.filter((item) => item.id !== id)), [])
  const updateLastUpdated = useCallback(() => setLastUpdated(new Date()), [])

  const validateSession = useCallback(async (session) => {
    if (!session) {
      setIdentity(null)
      setAuthState('login')
      return
    }
    const db = getSupabase()
    const { data, error } = await db.rpc('is_admin')
    if (error) throw error
    if (!data) {
      deniedRef.current = true
      await db.auth.signOut()
      setIdentity(null)
      setAuthState('denied')
      return
    }
    setIdentity(session.user)
    setAuthState('ready')
  }, [])

  useEffect(() => {
    if (!isSupabaseConfigured) return undefined
    let active = true
    const db = getSupabase()
    db.auth.getSession()
      .then(({ data, error }) => {
        if (error) throw error
        if (active) return validateSession(data.session)
        return undefined
      })
      .catch((error) => {
        if (active) {
          setAuthMessage(error.message)
          setAuthState('login')
        }
      })
    const { data: listener } = db.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT' && active && !deniedRef.current) {
        setIdentity(null)
        setAuthState('login')
      }
    })
    return () => {
      active = false
      listener.subscription.unsubscribe()
    }
  }, [validateSession])

  const login = async (email, password) => {
    setAuthMessage('')
    try {
      const db = getSupabase()
      const { data, error } = await db.auth.signInWithPassword({ email, password })
      if (error) throw error
      deniedRef.current = false
      await validateSession(data.session)
    } catch (error) {
      setAuthMessage(error.message || 'Unable to sign in.')
      const { data } = await getSupabase().auth.getSession()
      if (data.session) await getSupabase().auth.signOut()
    }
  }

  const signOut = async () => {
    try {
      const { error } = await getSupabase().auth.signOut()
      if (error) throw error
    } catch (error) {
      notify(error.message || 'Unable to sign out.', 'error')
    }
  }

  if (authState !== 'ready') {
    return (
      <>
        <AuthPanel
          state={authState}
          onLogin={login}
          onReturnToLogin={() => { deniedRef.current = false; setAuthMessage(''); setAuthState('login') }}
          message={authMessage}
        />
        <Toasts items={toasts} dismiss={dismiss} />
      </>
    )
  }

  const current = navigation.find((item) => item.title === activePage) ?? navigation[0]
  const Page = current.page
  return (
    <div className="admin-app min-h-screen md:flex">
      <aside className="admin-sidebar fixed bottom-0 left-0 right-0 z-30 flex h-[4.5rem] flex-row items-center justify-around border-t px-2 md:sticky md:top-0 md:h-screen md:w-60 md:shrink-0 md:flex-col md:items-stretch md:justify-start md:gap-1 md:border-r md:border-t-0 md:px-3 md:py-5">
        <a href="#" aria-label="ML Smart Expense admin home" className="admin-brand hidden items-center gap-3 px-3 pb-7 md:flex">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-sky-500 text-white"><BarChart3 size={19} /></span>
          <span className="min-w-0"><span className="block truncate text-sm font-semibold">ML Smart Expense</span><span className="mt-0.5 block text-[10px] font-medium uppercase tracking-[.16em]">Admin workspace</span></span>
        </a>
        <p className="admin-nav-label hidden px-3 pb-2 md:block">Workspace</p>
        {navigation.slice(0, 3).map(({ title, icon: Icon }) => (
          <button
            key={title}
            type="button"
            title={title}
            aria-label={title}
            aria-current={activePage === title ? 'page' : undefined}
            onClick={() => setActivePage(title)}
            className={`nav-icon ${activePage === title ? 'nav-icon-active' : ''}`}
          >
            <Icon size={18} aria-hidden="true" />
            <span>{title === 'Members' ? 'Accounts' : title === 'Flagged items' ? 'Flagged items' : title}</span>
          </button>
        ))}
        <p className="admin-nav-label hidden px-3 pb-2 pt-6 md:block">Analytics</p>
        {navigation.slice(3, 5).map(({ title, icon: Icon }) => (
          <button
            key={title}
            type="button"
            title={title}
            aria-label={title}
            aria-current={activePage === title ? 'page' : undefined}
            onClick={() => setActivePage(title)}
            className={`nav-icon ${activePage === title ? 'nav-icon-active' : ''}`}
          >
            <Icon size={18} aria-hidden="true" />
            <span>{title === 'Data & reports' ? 'Reports' : title}</span>
          </button>
        ))}
        <div className="hidden flex-1 md:block" />
        <button
          type="button"
          title="Settings"
          aria-label="Settings"
          aria-current={activePage === 'Settings' ? 'page' : undefined}
          onClick={() => setActivePage('Settings')}
          className={`nav-icon ${activePage === 'Settings' ? 'nav-icon-active' : ''}`}
        >
          <Settings size={18} aria-hidden="true" /><span>Settings</span>
        </button>
        <button type="button" title="Sign out" aria-label="Sign out" onClick={signOut} className="nav-icon">
          <LogOut size={18} aria-hidden="true" /><span>Sign out</span>
        </button>
      </aside>
      <main className="admin-main min-w-0 flex-1 px-4 pb-24 pt-4 md:px-7 md:pb-8 md:pt-5">
        <div className="mx-auto max-w-[1600px]">
          <header className="admin-topbar mb-6 flex min-h-12 items-center justify-between gap-4 border-b pb-4">
            <div className="flex items-center gap-3">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-sky-500/10 text-sky-400 md:hidden"><BarChart3 size={18} /></span>
              <div><h1 className="text-lg font-semibold tracking-tight">{activePage}</h1><p className="admin-breadcrumb hidden text-xs sm:block">Administration <span>/</span> {activePage}</p></div>
            </div>
            <div className="flex items-center gap-3 sm:gap-5">
              <div className="hidden text-right sm:block"><p className="admin-breadcrumb">Last updated</p><p className="text-xs font-medium">{lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</p></div>
              <div className="admin-profile flex items-center gap-2 rounded-xl border px-2 py-1.5" title={identity?.email}>
                <Avatar email={identity?.email} size="sm" />
                <span className="hidden max-w-36 truncate text-xs sm:block">{identity?.email || 'Administrator'}</span>
              </div>
            </div>
          </header>
          <AnimatePresence mode="wait">
            <motion.div key={activePage} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }} transition={{ duration: 0.18 }}>
              <Suspense fallback={<div className="grid gap-4 sm:grid-cols-2"><Skeleton className="h-36 rounded-3xl" /><Skeleton className="h-36 rounded-3xl" /><Skeleton className="h-36 rounded-3xl" /><Skeleton className="h-36 rounded-3xl" /></div>}>
                <Page notify={notify} signOut={signOut} navigate={setActivePage} onDataLoaded={updateLastUpdated} />
              </Suspense>
            </motion.div>
          </AnimatePresence>
        </div>
      </main>
      <Toasts items={toasts} dismiss={dismiss} />
    </div>
  )
}
