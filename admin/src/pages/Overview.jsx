import { useCallback, useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowDownRight, ArrowUpRight, CalendarDays, ChevronLeft, ChevronRight, Flag, Plus, ReceiptText,
  Sparkles, Users,
} from 'lucide-react'
import { Card, Avatar, AvatarStack, EmptyState, Modal, PageHeading, Skeleton, StatCard, Tag } from '../components/ui'
import { fetchDashboardStats, fetchExpenseDays, fetchRecentExpenses, fetchUsers } from '../lib/adminApi'
import { getSupabase } from '../lib/supabase'

const amount = (value) => Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })
const relativeTime = (value) => {
  if (!value) return 'No activity yet'
  const minutes = Math.max(1, Math.floor((Date.now() - new Date(value).getTime()) / 60000))
  if (minutes < 60) return `${minutes}m ago`
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`
  return `${Math.floor(minutes / 1440)}d ago`
}
const localRange = (date) => {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  const end = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1)
  return { from: start.toISOString(), to: end.toISOString() }
}

export default function Overview({ notify }) {
  const [stats, setStats] = useState(null)
  const [users, setUsers] = useState([])
  const [recent, setRecent] = useState([])
  const [days, setDays] = useState([])
  const [calendarMonth, setCalendarMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1))
  const [selectedDay, setSelectedDay] = useState(null)
  const [loading, setLoading] = useState(true)
  const [modalOpen, setModalOpen] = useState(false)
  const [adminEmail, setAdminEmail] = useState('')
  const [saving, setSaving] = useState(false)

  const loadOverview = useCallback(async () => {
    setLoading(true)
    try {
      const selectedDate = selectedDay
        ? new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), selectedDay)
        : null
      const range = selectedDate ? localRange(selectedDate) : {}
      const [dashboard, memberPage, expenses] = await Promise.all([
        fetchDashboardStats(),
        fetchUsers({ limit: 5 }),
        fetchRecentExpenses(5, range.from, range.to),
      ])
      setStats(dashboard)
      setUsers(memberPage.items)
      setRecent(expenses)
    } catch (error) {
      notify(error.message || 'Could not load the overview.', 'error')
    } finally {
      setLoading(false)
    }
  }, [calendarMonth, notify, selectedDay])

  const loadDays = useCallback(async () => {
    try {
      setDays(await fetchExpenseDays(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1))
    } catch (error) {
      notify(error.message || 'Could not load calendar activity.', 'error')
    }
  }, [calendarMonth, notify])

  useEffect(() => { loadOverview() }, [loadOverview])
  useEffect(() => { loadDays() }, [loadDays])

  const monthTitle = calendarMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
  const dayCounts = useMemo(() => new Map(days.map((row) => [Number(row.day), Number(row.expense_count)])), [days])
  const firstDay = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1).getDay()
  const dayCount = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 0).getDate()
  const calendarCells = [...Array(firstDay).fill(null), ...Array.from({ length: dayCount }, (_, index) => index + 1)]
  const today = new Date()
  const isCurrentMonth = today.getFullYear() === calendarMonth.getFullYear() && today.getMonth() === calendarMonth.getMonth()

  const addAdmin = async (event) => {
    event.preventDefault()
    setSaving(true)
    try {
      const { error } = await getSupabase().rpc('add_admin', { p_email: adminEmail.trim() })
      if (error) throw error
      notify('Administrator access granted.')
      setAdminEmail('')
      setModalOpen(false)
      await loadOverview()
    } catch (error) {
      notify(error.message || 'Could not add that administrator.', 'error')
    } finally {
      setSaving(false)
    }
  }

  const moveMonth = (delta) => {
    setCalendarMonth((month) => new Date(month.getFullYear(), month.getMonth() + delta, 1))
    setSelectedDay(null)
  }

  return (
    <>
      <PageHeading eyebrow="Admin workspace" title="Overview" detail="A live snapshot of spending and member activity." />
      <div className="grid gap-5 2xl:grid-cols-[minmax(0,1.55fr)_minmax(320px,.85fr)]">
        <div className="space-y-5">
          <Card className="overflow-hidden bg-gradient-to-br from-violet-100/90 via-fuchsia-50/90 to-sky-100/80 p-6 md:p-8">
            <div className="flex flex-wrap items-center justify-between gap-5">
              <div className="max-w-xl">
                <Tag>Community finances</Tag>
                <h2 className="mt-4 text-2xl font-semibold tracking-tight text-violet-950 md:text-3xl">Healthy spending starts together</h2>
                <p className="mt-2 max-w-lg text-sm leading-6 text-violet-800/80">Invite a trusted teammate to help review spending and support your members.</p>
              </div>
              <button type="button" onClick={() => setModalOpen(true)} className="button-primary shrink-0">
                <Plus size={17} /> Add admin
              </button>
            </div>
          </Card>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {loading || !stats ? (
              Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-36 rounded-3xl" />)
            ) : (
              <>
                <Card className="min-h-36">
                  <div className="flex items-center justify-between">
                    <span className="grid h-10 w-10 place-items-center rounded-2xl bg-violet-100 text-violet-600"><Users size={19} /></span>
                    <AvatarStack users={users} />
                  </div>
                  <p className="mt-4 text-2xl font-semibold text-ink">{Number(stats.members).toLocaleString()}</p>
                  <p className="mt-1 text-sm text-muted">Members</p>
                </Card>
                <StatCard icon={ReceiptText} label="Total expenses" value={Number(stats.total_expenses).toLocaleString()} tone="blue" />
                <StatCard icon={ArrowDownRight} label="Spent this month" value={amount(stats.spent_this_month)} detail={monthTitle} tone="pink" />
                <StatCard icon={Flag} label="Flagged expenses" value={Number(stats.flagged_expenses).toLocaleString()} tone="amber" />
              </>
            )}
          </div>

          <Card className="flex flex-col justify-between gap-5 overflow-hidden bg-gradient-to-r from-violet-500 via-purple-500 to-fuchsia-500 text-white sm:flex-row sm:items-center">
            <div>
              <div className="flex items-center gap-2 text-violet-100"><Sparkles size={18} /><span className="text-sm font-medium">A clearer financial picture</span></div>
              <h3 className="mt-3 text-xl font-semibold">Turn activity into helpful insight.</h3>
              <p className="mt-1 max-w-lg text-sm text-white/85">Review member budgets, spot unusual expenses, and keep everyone in sync.</p>
            </div>
            <div className="min-w-36 rounded-2xl bg-white/15 p-4 backdrop-blur">
              <p className="text-xs text-white/80">Synced records</p>
              <p className="mt-1 text-2xl font-semibold">{loading ? '—' : `${Number(stats?.synced_percent || 0).toFixed(0)}%`}</p>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/25"><div className="h-full rounded-full bg-white" style={{ width: `${Math.min(100, Number(stats?.synced_percent || 0))}%` }} /></div>
            </div>
          </Card>

          <Card>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold text-ink">{selectedDay ? `Expenses on ${monthTitle} ${selectedDay}` : 'Latest expenses'}</h2>
                <p className="mt-1 text-xs text-muted">{selectedDay ? 'Choose the selected date again to clear the filter.' : 'Recent activity across all members.'}</p>
              </div>
              {selectedDay && <button type="button" onClick={() => setSelectedDay(null)} className="button-secondary">Clear date</button>}
            </div>
            {loading ? <div className="space-y-3">{[1, 2, 3].map((n) => <Skeleton key={n} className="h-12" />)}</div> : recent.length === 0 ? (
              <EmptyState title={selectedDay ? 'No expenses on this day' : 'No expenses yet'} detail="New activity will appear here as it is recorded." />
            ) : (
              <div className="divide-y divide-violet-50">
                {recent.map((expense) => (
                  <div key={expense.id} className="flex items-center gap-3 py-3">
                    <span className="grid h-10 w-10 place-items-center rounded-2xl bg-violet-50 text-violet-600"><ReceiptText size={18} /></span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-ink">{expense.category}</p>
                      <p className="text-xs text-muted">{relativeTime(expense.created_at)}</p>
                    </div>
                    {expense.flagged && <Tag tone={4}>Flagged</Tag>}
                    <p className="text-sm font-semibold text-ink">{amount(expense.amount)}</p>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <p className="font-semibold text-ink">{monthTitle}</p>
                <p className="mt-1 text-xs text-muted">Activity by day</p>
              </div>
              <div className="flex gap-1">
                <button type="button" aria-label="Previous month" onClick={() => moveMonth(-1)} className="button-secondary px-2.5"><ChevronLeft size={16} /></button>
                <button type="button" aria-label="Next month" onClick={() => moveMonth(1)} className="button-secondary px-2.5"><ChevronRight size={16} /></button>
              </div>
            </div>
            <div className="grid grid-cols-7 gap-1 text-center">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => <span key={day} className="py-2 text-[10px] font-semibold uppercase tracking-wide text-muted">{day}</span>)}
              {calendarCells.map((day, index) => {
                if (!day) return <span key={`blank-${index}`} />
                const hasExpenses = dayCounts.has(day)
                const active = selectedDay === day
                const isToday = isCurrentMonth && today.getDate() === day
                return (
                  <button
                    key={day}
                    type="button"
                    aria-label={`${monthTitle} ${day}${hasExpenses ? `, ${dayCounts.get(day)} expenses` : ''}`}
                    aria-pressed={active}
                    onClick={() => setSelectedDay(active ? null : day)}
                    className={`relative mx-auto grid h-9 w-9 place-items-center rounded-full text-sm transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-500 ${
                      active ? 'bg-violet-500 text-white' : isToday ? 'bg-violet-100 font-semibold text-violet-800' : 'text-slate-600 hover:bg-violet-50'
                    }`}
                  >
                    {day}
                    {hasExpenses && !active && <span className="absolute bottom-1 h-1 w-1 rounded-full bg-fuchsia-500" />}
                  </button>
                )
              })}
            </div>
            <div className="mt-3 flex items-center gap-2 text-xs text-muted"><span className="h-2 w-2 rounded-full bg-fuchsia-500" /> Day with expenses</div>
          </Card>

          <Card>
            <div className="mb-4 flex items-center gap-2"><ArrowUpRight size={18} className="text-violet-500" /><h2 className="font-semibold text-ink">Notifications</h2></div>
            {loading ? <div className="space-y-4">{[1, 2, 3].map((n) => <Skeleton key={n} className="h-12" />)}</div> : (
              <div className="space-y-4">
                {recent.slice(0, 4).map((expense) => (
                  <div key={expense.id} className="flex items-center gap-3">
                    <Avatar email={users.find((member) => member.id === expense.user_id)?.email || 'Member'} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-slate-700">{expense.flagged ? 'Flagged expense added' : 'New expense added'} · {expense.category}</p>
                      <p className="text-xs text-muted">{relativeTime(expense.created_at)}</p>
                    </div>
                  </div>
                ))}
                {users.slice(0, 2).map((user) => (
                  <div key={`member-${user.id}`} className="flex items-center gap-3">
                    <Avatar email={user.email} size="sm" />
                    <div className="min-w-0 flex-1"><p className="truncate text-sm text-slate-700">Member joined · {user.email}</p><p className="text-xs text-muted">{relativeTime(user.created_at)}</p></div>
                  </div>
                ))}
                {recent.length === 0 && users.length === 0 && <EmptyState title="Nothing new to report" />}
              </div>
            )}
          </Card>

          <Card className="bg-white/55">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-2xl bg-sky-100 text-sky-600"><CalendarDays size={18} /></span>
              <div><p className="text-sm font-semibold text-ink">Stay on top of the month</p><p className="mt-1 text-xs text-muted">Calendar highlights follow real expense activity.</p></div>
            </div>
          </Card>
        </div>
      </div>
      <Modal open={modalOpen} title="Add an administrator" onClose={() => setModalOpen(false)}>
        <p className="mb-4 text-sm leading-6 text-muted">Grant admin access to an existing account. They will be able to review members, budgets, and expenses.</p>
        <form onSubmit={addAdmin} className="space-y-4">
          <label className="form-label">Account email
            <input autoFocus type="email" required value={adminEmail} onChange={(event) => setAdminEmail(event.target.value)} placeholder="teammate@example.com" className="input-control" />
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" className="button-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
            <button type="submit" className="button-primary" disabled={saving}>{saving ? 'Adding…' : 'Grant admin access'}</button>
          </div>
        </form>
      </Modal>
    </>
  )
}
