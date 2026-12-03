import { useCallback, useEffect, useState } from 'react'
import { Download, Flag, ReceiptText, Search, UserRound, Wallet } from 'lucide-react'
import {
  Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { Card, Avatar, Table, EmptyState, PageHeading, Pager, Skeleton, StatCard, Tag } from '../components/ui'
import { fetchMemberBudgets, fetchMemberCategories, fetchMemberStats, fetchUsers, PAGE_SIZE } from '../lib/adminApi'
import { getSupabase } from '../lib/supabase'
import { downloadCsv } from '../lib/csv'
import { useDebouncedValue } from '../hooks/useDebouncedValue'

const amount = (value) => Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })
const relativeTime = (value) => {
  if (!value) return 'No activity'
  const minutes = Math.max(1, Math.floor((Date.now() - new Date(value).getTime()) / 60000))
  return minutes < 60 ? `${minutes}m ago` : minutes < 1440 ? `${Math.floor(minutes / 60)}h ago` : `${Math.floor(minutes / 1440)}d ago`
}

export default function Members({ notify }) {
  const [searchText, setSearchText] = useState('')
  const search = useDebouncedValue(searchText)
  const [page, setPage] = useState(0)
  const [users, setUsers] = useState([])
  const [totalUsers, setTotalUsers] = useState(0)
  const [selectedId, setSelectedId] = useState(null)
  const [stats, setStats] = useState(null)
  const [categories, setCategories] = useState([])
  const [budgets, setBudgets] = useState([])
  const [activity, setActivity] = useState([])
  const [loading, setLoading] = useState(true)
  const [detailLoading, setDetailLoading] = useState(false)
  const [exporting, setExporting] = useState(false)

  const loadUsers = useCallback(async () => {
    setLoading(true)
    try {
      const result = await fetchUsers({ limit: PAGE_SIZE, offset: page * PAGE_SIZE, search })
      setUsers(result.items)
      setTotalUsers(result.total)
      setSelectedId((current) => result.items.some((user) => user.id === current) ? current : result.items[0]?.id ?? null)
    } catch (error) {
      notify(error.message || 'Could not load members.', 'error')
    } finally {
      setLoading(false)
    }
  }, [notify, page, search])

  useEffect(() => { setPage(0) }, [search])
  useEffect(() => { loadUsers() }, [loadUsers])

  const selected = users.find((user) => user.id === selectedId)
  const loadMember = useCallback(async () => {
    if (!selectedId) {
      setStats(null)
      setCategories([])
      setBudgets([])
      setActivity([])
      return
    }
    setDetailLoading(true)
    try {
      const db = getSupabase()
      const [memberStats, memberCategories, memberBudgets, recentResult] = await Promise.all([
        fetchMemberStats(selectedId),
        fetchMemberCategories(selectedId),
        fetchMemberBudgets(selectedId),
        db.from('expenses').select('id,category,amount,note,created_at,flagged').eq('user_id', selectedId).order('created_at', { ascending: false }).limit(5),
      ])
      if (recentResult.error) throw recentResult.error
      setStats(memberStats)
      setCategories(memberCategories)
      setBudgets(memberBudgets)
      setActivity(recentResult.data ?? [])
    } catch (error) {
      notify(error.message || 'Could not load the member profile.', 'error')
    } finally {
      setDetailLoading(false)
    }
  }, [notify, selectedId])
  useEffect(() => { loadMember() }, [loadMember])

  const toggleFlag = async () => {
    if (!selected || !stats) return
    const next = !stats.user_flagged
    setStats((current) => ({ ...current, user_flagged: next }))
    try {
      const { error } = await getSupabase().rpc('admin_set_user_flag', { p_user_id: selected.id, p_flagged: next })
      if (error) throw error
      notify(next ? 'Member flagged for review.' : 'Member flag removed.')
    } catch (error) {
      setStats((current) => ({ ...current, user_flagged: !next }))
      notify(error.message || 'Could not update member flag.', 'error')
    }
  }

  const exportMember = async () => {
    if (!selected) return
    setExporting(true)
    try {
      const rows = []
      for (let offset = 0; ; offset += PAGE_SIZE) {
        const { data, error } = await getSupabase()
          .from('expenses')
          .select('id,user_id,amount,category,payment,note,created_at,updated_at,synced,flagged')
          .eq('user_id', selected.id)
          .order('created_at', { ascending: false })
          .range(offset, offset + PAGE_SIZE - 1)
        if (error) throw error
        rows.push(...(data ?? []))
        if (!data || data.length < PAGE_SIZE) break
      }
      downloadCsv(`member-expenses-${selected.id}.csv`, rows)
      notify(`Exported ${rows.length} expense records.`)
    } catch (error) {
      notify(error.message || 'Could not export member data.', 'error')
    } finally {
      setExporting(false)
    }
  }

  const categoryMax = Math.max(1, ...categories.map((item) => Number(item.amount)))
  const profileColumns = [
    { key: 'category', label: 'Category', render: (row) => <Tag>{row.category}</Tag> },
    { key: 'limit_amount', label: 'Budget', render: (row) => amount(row.limit_amount) },
    { key: 'spent', label: 'Actual', render: (row) => amount(row.spent) },
    { key: 'period_start', label: 'Period', render: (row) => `${row.period_start} – ${row.period_end}` },
  ]

  return (
    <>
      <PageHeading eyebrow="People" title="Members" detail="Search accounts and review individual spending patterns." />
      <div className="grid gap-5 xl:grid-cols-[280px_minmax(0,1fr)]">
        <Card className="h-fit xl:sticky xl:top-5">
          <label className="relative block">
            <span className="sr-only">Search members by email</span>
            <Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input value={searchText} onChange={(event) => setSearchText(event.target.value)} placeholder="Search members" className="input-control !mt-0 !pl-10" />
          </label>
          <p className="mb-3 mt-4 text-xs font-semibold uppercase tracking-wide text-muted">{totalUsers.toLocaleString()} members</p>
          <div className="max-h-[60vh] space-y-1 overflow-y-auto pr-1">
            {loading ? [1, 2, 3, 4].map((n) => <Skeleton key={n} className="h-14" />) : users.map((user) => (
              <button key={user.id} type="button" onClick={() => setSelectedId(user.id)} className={`flex w-full items-center gap-3 rounded-2xl p-3 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-500 ${user.id === selectedId ? 'bg-violet-100/80' : 'hover:bg-violet-50'}`}>
                <Avatar email={user.email} size="sm" />
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-700">{user.email}</span>
              </button>
            ))}
            {!loading && users.length === 0 && <EmptyState title="No members found" detail="Try a different email search." />}
          </div>
          <Pager page={page} total={totalUsers} pageSize={PAGE_SIZE} onChange={setPage} />
        </Card>

        {!selected ? (
          <Card><EmptyState title="Select a member" detail="Choose a member from the list to view their profile." /></Card>
        ) : (
          <div className="space-y-5">
            <Card className="overflow-hidden !p-0">
              <div className="h-32 bg-gradient-to-r from-pink-200 via-violet-200 to-sky-200 md:h-40" />
              <div className="flex flex-wrap items-end justify-between gap-4 px-5 pb-5">
                <div className="-mt-9 flex min-w-0 items-end gap-3">
                  <Avatar email={selected.email} size="lg" className="ring-4 ring-white" />
                  <div className="min-w-0 pb-1">
                    <h2 className="max-w-xl truncate text-lg font-semibold text-ink">{selected.email}</h2>
                    <p className="mt-1 text-xs text-muted">Joined {new Date(selected.created_at).toLocaleDateString()}</p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={toggleFlag} disabled={detailLoading} className="button-secondary">
                    <Flag size={16} className={stats?.user_flagged ? 'text-rose-500' : ''} />{stats?.user_flagged ? 'Unflag user' : 'Flag user'}
                  </button>
                  <button type="button" onClick={exportMember} disabled={exporting} className="button-secondary"><Download size={16} />{exporting ? 'Exporting…' : 'Export CSV'}</button>
                </div>
              </div>
            </Card>

            <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-4">
              {detailLoading ? [1, 2, 3, 4].map((n) => <Skeleton key={n} className="h-36 rounded-3xl" />) : (
                <>
                  <StatCard icon={ReceiptText} label="Expenses logged" value={Number(stats?.total_expenses || 0).toLocaleString()} tone="blue" />
                  <StatCard icon={Wallet} label="Total spent" value={amount(stats?.total_spent)} tone="pink" />
                  <StatCard icon={UserRound} label="Top category" value={stats?.top_category || '—'} tone="violet" />
                  <StatCard icon={Flag} label="Last active" value={relativeTime(stats?.last_active)} tone="green" />
                </>
              )}
            </div>

            <div className="grid gap-5 2xl:grid-cols-2">
              <Card>
                <h3 className="mb-4 font-semibold text-ink">Recent activity</h3>
                {detailLoading ? <div className="space-y-3">{[1, 2, 3].map((n) => <Skeleton key={n} className="h-12" />)}</div> : activity.length === 0 ? (
                  <EmptyState title="No expense activity yet" />
                ) : (
                  <div className="divide-y divide-violet-50">
                    {activity.map((expense) => (
                      <div key={expense.id} className="flex items-center gap-3 py-3">
                        <span className="grid h-9 w-9 place-items-center rounded-xl bg-violet-50 text-violet-600"><ReceiptText size={17} /></span>
                        <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium text-ink">{expense.category}</p><p className="truncate text-xs text-muted">{expense.note || relativeTime(expense.created_at)}</p></div>
                        {expense.flagged && <Tag tone={4}>Flagged</Tag>}
                        <span className="text-sm font-semibold text-ink">{amount(expense.amount)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
              <Card>
                <h3 className="mb-4 font-semibold text-ink">Category focus</h3>
                {categories.length === 0 ? <EmptyState title="No categories to chart" /> : (
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={categories.slice(0, 7)} layout="vertical" margin={{ left: 8, right: 12 }}>
                        <CartesianGrid stroke="#eeeaff" horizontal={false} />
                        <XAxis type="number" hide />
                        <YAxis dataKey="category" type="category" width={90} tickLine={false} axisLine={false} tick={{ fill: '#77738a', fontSize: 11 }} />
                        <Tooltip formatter={(value) => amount(value)} cursor={{ fill: '#f8f6ff' }} />
                        <Bar dataKey="amount" fill="#a78bfa" radius={[0, 8, 8, 0]} maxBarSize={24} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Card>
            </div>
            <Card>
              <h3 className="mb-4 font-semibold text-ink">Budgets vs actual spending</h3>
              {budgets.length === 0 ? <EmptyState title="No budgets set" detail="This member has not created a budget yet." /> : (
                <Table columns={profileColumns} rows={budgets} empty="No budgets found." />
              )}
            </Card>
          </div>
        )}
      </div>
    </>
  )
}
