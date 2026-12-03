import { useEffect, useRef } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { X } from 'lucide-react'

export function Card({ children, className = '', ...props }) {
  return (
    <motion.section
      whileHover={{ y: -5 }}
      transition={{ type: 'spring', stiffness: 280, damping: 24 }}
      className={`surface-card rounded-3xl border border-white/80 bg-white/70 p-5 shadow-soft backdrop-blur-xl ${className}`}
      {...props}
    >
      {children}
    </motion.section>
  )
}

export function StatCard({ icon: Icon, label, value, detail, tone = 'violet' }) {
  const tones = {
    violet: 'bg-violet-100 text-violet-600',
    pink: 'bg-pink-100 text-pink-600',
    blue: 'bg-sky-100 text-sky-600',
    green: 'bg-emerald-100 text-emerald-600',
    amber: 'bg-amber-100 text-amber-700',
  }
  return (
    <Card className="min-h-36">
      <div className="flex items-start justify-between gap-3">
        <div className={`grid h-10 w-10 place-items-center rounded-2xl ${tones[tone]}`}>
          <Icon size={19} aria-hidden="true" />
        </div>
        {detail && <span className="text-xs font-medium text-muted">{detail}</span>}
      </div>
      <p className="mt-4 truncate text-2xl font-semibold tracking-tight text-ink">{value}</p>
      <p className="mt-1 text-sm text-muted">{label}</p>
    </Card>
  )
}

export function Avatar({ email = '', size = 'md', className = '' }) {
  const sizes = { sm: 'h-8 w-8 text-xs', md: 'h-10 w-10 text-sm', lg: 'h-16 w-16 text-xl' }
  const initial = email.trim().charAt(0).toUpperCase() || '?'
  return (
    <span
      aria-label={email || 'Member'}
      title={email || 'Member'}
      className={`inline-grid shrink-0 place-items-center rounded-full bg-gradient-to-br from-violet-200 via-fuchsia-100 to-sky-200 font-semibold text-violet-800 ring-2 ring-white ${sizes[size]} ${className}`}
    >
      {initial}
    </span>
  )
}

export function AvatarStack({ users = [], limit = 4 }) {
  return (
    <div className="flex -space-x-2" aria-label={`${users.length} members`}>
      {users.slice(0, limit).map((user) => (
        <Avatar key={user.id} email={user.email} size="sm" />
      ))}
      {users.length > limit && (
        <span className="inline-grid h-8 w-8 place-items-center rounded-full bg-violet-100 text-xs font-semibold text-violet-700 ring-2 ring-white">
          +{users.length - limit}
        </span>
      )}
    </div>
  )
}

export function Tabs({ items, value, onChange, label = 'Filters' }) {
  return (
    <div role="tablist" aria-label={label} className="flex flex-wrap gap-2">
      {items.map((item) => {
        const key = typeof item === 'string' ? item : item.value
        const text = typeof item === 'string' ? item : item.label
        const active = value === key
        return (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(key)}
            className={`rounded-full px-4 py-2 text-sm font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-500 ${
              active ? 'bg-violet-500 text-white shadow-sm' : 'bg-white/80 text-muted hover:bg-violet-100 hover:text-violet-800'
            }`}
          >
            {text}
          </button>
        )
      })}
    </div>
  )
}

export function Tag({ children, tone = 0, className = '' }) {
  const tones = [
    'bg-violet-100 text-violet-800',
    'bg-pink-100 text-pink-800',
    'bg-sky-100 text-sky-800',
    'bg-emerald-100 text-emerald-800',
    'bg-amber-100 text-amber-900',
  ]
  return (
    <span className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-medium ${tones[tone % tones.length]} ${className}`}>
      {children}
    </span>
  )
}

export function Modal({ open, title, onClose, children }) {
  const closeRef = useRef(null)
  const dialogRef = useRef(null)
  const onCloseRef = useRef(onClose)
  useEffect(() => { onCloseRef.current = onClose }, [onClose])
  useEffect(() => {
    if (!open) return undefined
    const previousFocus = document.activeElement
    closeRef.current?.focus()
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        onCloseRef.current()
        return
      }
      if (event.key !== 'Tab') return
      const focusable = dialogRef.current?.querySelectorAll(
        'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
      )
      if (!focusable?.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && (document.activeElement === first || !dialogRef.current.contains(document.activeElement))) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && (document.activeElement === last || !dialogRef.current.contains(document.activeElement))) {
        event.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      previousFocus?.focus?.()
    }
  }, [open])
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 grid place-items-center bg-slate-900/30 p-4 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-title"
            ref={dialogRef}
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8 }}
            className="w-full max-w-md rounded-3xl border border-white bg-white p-6 shadow-2xl"
          >
            <div className="mb-5 flex items-center justify-between gap-3">
              <h2 id="modal-title" className="text-lg font-semibold text-ink">{title}</h2>
              <button
                ref={closeRef}
                type="button"
                aria-label="Close dialog"
                onClick={onClose}
                className="rounded-xl p-2 text-muted hover:bg-violet-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-500"
              >
                <X size={18} />
              </button>
            </div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export function Table({ columns, rows, rowKey = 'id', empty = 'No records found.' }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-left text-sm">
        <thead>
          <tr className="border-b border-violet-100 text-xs uppercase tracking-wide text-muted">
            {columns.map((column) => <th key={column.key} className="px-3 py-3 font-medium">{column.label}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-violet-50">
          {rows.map((row, index) => (
            <tr key={row[rowKey] ?? index} className="text-slate-700">
              {columns.map((column) => (
                <td key={column.key} className="px-3 py-3 align-middle">
                  {column.render ? column.render(row) : row[column.key]}
                </td>
              ))}
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={columns.length} className="px-3 py-8 text-center text-muted">{empty}</td></tr>}
        </tbody>
      </table>
    </div>
  )
}
export const DataTable = Table

export function EmptyState({ title, detail, action }) {
  return (
    <div className="grid min-h-40 place-items-center py-8 text-center">
      <div>
        <p className="font-semibold text-ink">{title}</p>
        {detail && <p className="mt-1 text-sm text-muted">{detail}</p>}
        {action && <div className="mt-4">{action}</div>}
      </div>
    </div>
  )
}

export function Skeleton({ className = '' }) {
  return <div aria-hidden="true" className={`animate-pulse rounded-2xl bg-violet-100/80 ${className}`} />
}

export function ProgressRing({ value = 0, label = 'Progress' }) {
  const radius = 48
  const circumference = 2 * Math.PI * radius
  const progress = Math.max(0, Math.min(100, Number(value) || 0))
  return (
    <div className="relative mx-auto h-36 w-36" role="img" aria-label={`${label}: ${progress.toFixed(1)} percent`}>
      <svg viewBox="0 0 120 120" className="-rotate-90">
        <circle cx="60" cy="60" r={radius} fill="none" stroke="#eeeaff" strokeWidth="10" />
        <motion.circle
          cx="60"
          cy="60"
          r={radius}
          fill="none"
          stroke="#8b5cf6"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: circumference * (1 - progress / 100) }}
          transition={{ duration: 0.8, ease: 'easeOut' }}
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center text-xl font-semibold text-ink">{progress.toFixed(1)}%</span>
    </div>
  )
}

export function PageHeading({ eyebrow, title, detail, actions }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        {eyebrow && <p className="mb-1 text-xs font-semibold uppercase tracking-[.18em] text-violet-500">{eyebrow}</p>}
        <h1 className="text-2xl font-semibold tracking-tight text-ink md:text-3xl">{title}</h1>
        {detail && <p className="mt-1 text-sm text-muted">{detail}</p>}
      </div>
      {actions}
    </div>
  )
}

export function Pager({ page, total, pageSize, onChange }) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  return (
    <div className="mt-4 flex items-center justify-between gap-3 text-sm text-muted">
      <span>{total.toLocaleString()} records · page {page + 1} of {pages}</span>
      <div className="flex gap-2">
        <button type="button" disabled={page === 0} onClick={() => onChange(page - 1)} className="button-secondary disabled:cursor-not-allowed disabled:opacity-40">Previous</button>
        <button type="button" disabled={page + 1 >= pages} onClick={() => onChange(page + 1)} className="button-secondary disabled:cursor-not-allowed disabled:opacity-40">Next</button>
      </div>
    </div>
  )
}
