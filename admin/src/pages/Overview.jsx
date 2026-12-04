import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from 'recharts'
import {
  CircleDollarSign, Flag, Plus, ReceiptText, Users,
} from 'lucide-react'
import { Modal } from '../components/ui'
import { fetchDashboardStats, fetchExpenseMonths, fetchRecentExpenses } from '../lib/adminApi'
import { getSupabase } from '../lib/supabase'

const palette = ['#368bff', '#36c6d1', '#8e75ff', '#56b8ff', '#f4b85c', '#eb72ac', '#8cabc9']
const currency = (value) => `$${Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`
const compactCurrency = (value) => `$${Number(value || 0).toLocaleString(undefined, { notation: 'compact', maximumFractionDigits: 1 })}`
const dateLabel = (value) => value
  ? new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  : '—'
const monthKey = (year, month) => `${year}-${String(month).padStart(2, '0')}`

function PanelHeading({ title, detail, action }) {
  return (
    <div className="dashboard-panel-heading">
      <div><h2>{title}</h2>{detail && <p>{detail}</p>}</div>
      {action}
    </div>
  )
}

function MetricCard({ icon: Icon, label, value, detail, tone = 'blue', loading }) {
  return (
    <section className="dashboard-metric">
      <div className="flex items-start justify-between gap-2">
        <p className="dashboard-metric-label">{label}</p>
        <span className={`dashboard-metric-icon metric-${tone}`}><Icon size={17} /></span>
      </div>
      <p className="dashboard-metric-value">{loading ? '—' : value}</p>
      <div className="dashboard-metric-foot">
        <span className="metric-foot-muted">{detail}</span>
      </div>
    </section>
  )
}

function EmptyChart({ children = 'No expense data available yet.' }) {
  return <div className="dashboard-empty">{children}</div>
}

function ChartTooltip({ active, payload, label, amount = false }) {
  if (!active || !payload?.length) return null
  return (
    <div className="dashboard-tooltip">
      <p>{label}</p>
      {payload.map((item) => (
        <div key={item.dataKey} className="flex items-center justify-between gap-5">
          <span style={{ color: item.color }}>{item.name}</span>
          <strong>{amount ? currency(item.value) : Number(item.value).toLocaleString()}</strong>
        </div>
      ))}
    </div>
  )
}

export default function Overview({ notify, navigate, onDataLoaded }) {
  const [stats, setStats] = useState(null)
  const [months, setMonths] = useState([])
  const [expenses, setExpenses] = useState([])
  const [loading, setLoading] = useState(true)
  const [modalOpen, setModalOpen] = useState(false)
  const [adminEmail, setAdminEmail] = useState('')
  const [saving, setSaving] = useState(false)

  const loadOverview = useCallback(async () => {
    setLoading(true)
    try {
      const [dashboard, monthPage, recent] = await Promise.all([
        fetchDashboardStats(),
        fetchExpenseMonths({ limit: 12 }),
        fetchRecentExpenses(50),
      ])
      setStats(dashboard)
      setMonths(monthPage?.items ?? [])
      setExpenses(recent)
      onDataLoaded?.()
    } catch (error) {
      notify(error.message || 'Could not load the overview.', 'error')
    } finally {
      setLoading(false)
    }
  }, [notify, onDataLoaded])

  useEffect(() => { loadOverview() }, [loadOverview])

  const monthTrend = useMemo(() => {
    const indexed = new Map(months.map((row) => [monthKey(row.year, row.month), row]))
    const today = new Date()
    return Array.from({ length: 12 }, (_, index) => {
      const date = new Date(today.getFullYear(), today.getMonth() - 11 + index, 1)
      const row = indexed.get(monthKey(date.getFullYear(), date.getMonth() + 1))
      return {
        month: date.toLocaleDateString(undefined, { month: 'short' }),
        expenses: Number(row?.expense_count ?? 0),
        synced: Number(row?.synced_count ?? 0),
      }
    })
  }, [months])

  const categoryData = useMemo(() => {
    const totals = new Map()
    expenses.forEach((expense) => {
      const category = expense.category || 'Uncategorized'
      totals.set(category, (totals.get(category) ?? 0) + Number(expense.amount || 0))
    })
    return [...totals.entries()]
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6)
  }, [expenses])

  const recentAmounts = useMemo(() => expenses.slice(0, 7).reverse().map((expense) => ({
    label: dateLabel(expense.created_at),
    amount: Number(expense.amount || 0),
    category: expense.category || 'Expense',
  })), [expenses])

  const flaggedExpenses = expenses.filter((expense) => expense.flagged).slice(0, 5)
  const total = Number(stats?.total_expenses || 0)
  const currentMonth = new Date().toLocaleDateString(undefined, { month: 'long', year: 'numeric' })

  const addAdmin = async (event) => {
    event.preventDefault()
    setSaving(true)
    try {
      const { error } = await getSupabase().rpc('add_admin', { p_email: adminEmail.trim() })
      if (error) throw error
      notify('Administrator access granted.')
      setAdminEmail('')
      setModalOpen(false)
    } catch (error) {
      notify(error.message || 'Could not add that administrator.', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <div className="dashboard-intro">
        <div>
          <p className="dashboard-eyebrow">FINANCIAL OVERVIEW</p>
          <h2>Welcome back</h2>
          <p>Here’s what’s happening across your accounts today.</p>
        </div>
        <button type="button" onClick={() => setModalOpen(true)} className="dashboard-add-button">
          <Plus size={16} /> Add administrator
        </button>
      </div>

      <div className="dashboard-metrics-grid">
        <MetricCard icon={Users} label="Total members" value={Number(stats?.members || 0).toLocaleString()} detail="Registered accounts" tone="blue" loading={loading} />
        <MetricCard icon={ReceiptText} label="Total expenses" value={total.toLocaleString()} detail={`${Number(stats?.synced_percent || 0).toFixed(0)}% synced`} tone="cyan" loading={loading} />
        <MetricCard icon={CircleDollarSign} label="Spent this month" value={currency(stats?.spent_this_month)} detail={currentMonth} tone="violet" loading={loading} />
        <MetricCard icon={Flag} label="Flagged expenses" value={Number(stats?.flagged_expenses || 0).toLocaleString()} detail="Requires review" tone="amber" loading={loading} />
      </div>

      <div className="dashboard-main-grid">
        <section className="dashboard-panel dashboard-trend-panel">
          <PanelHeading title="Expense activity" detail="Monthly records and successful syncs · last 12 months" />
          {months.length === 0 && !loading ? <EmptyChart /> : (
            <div className="dashboard-chart trend-chart">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={monthTrend} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <defs>
                    <linearGradient id="expenseArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#328aff" stopOpacity={0.28} /><stop offset="95%" stopColor="#328aff" stopOpacity={0} /></linearGradient>
                    <linearGradient id="syncArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#35c7ce" stopOpacity={0.19} /><stop offset="95%" stopColor="#35c7ce" stopOpacity={0} /></linearGradient>
                  </defs>
                  <CartesianGrid stroke="#26364a" strokeDasharray="3 5" vertical={false} />
                  <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: '#8292a8', fontSize: 11 }} dy={8} />
                  <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: '#8292a8', fontSize: 10 }} />
                  <Tooltip content={<ChartTooltip />} />
                  <Area type="monotone" dataKey="expenses" name="Expenses" stroke="#378dff" strokeWidth={2.5} fill="url(#expenseArea)" activeDot={{ r: 4, fill: '#378dff', stroke: '#172438', strokeWidth: 2 }} />
                  <Area type="monotone" dataKey="synced" name="Synced" stroke="#39c5ce" strokeWidth={2} fill="url(#syncArea)" activeDot={{ r: 3, fill: '#39c5ce', stroke: '#172438', strokeWidth: 2 }} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
          <div className="dashboard-legend"><span><i className="legend-blue" /> Expenses</span><span><i className="legend-cyan" /> Synced records</span></div>
        </section>

        <section className="dashboard-panel dashboard-distribution-panel">
          <PanelHeading title="Expense distribution" detail={`By category · latest ${Math.min(expenses.length, 50)} records`} />
          {categoryData.length === 0 ? <EmptyChart /> : (
            <>
              <div className="dashboard-chart donut-chart">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={categoryData} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="88%" paddingAngle={3} stroke="none">
                      {categoryData.map((item, index) => <Cell key={item.name} fill={palette[index % palette.length]} />)}
                    </Pie>
                    <Tooltip content={<ChartTooltip amount />} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="donut-center"><strong>{currency(categoryData.reduce((sum, item) => sum + item.value, 0))}</strong><span>recent spend</span></div>
              </div>
              <div className="dashboard-category-legend">
                {categoryData.slice(0, 6).map((category, index) => (
                  <div key={category.name}><i style={{ backgroundColor: palette[index % palette.length] }} /><span>{category.name}</span><strong>{compactCurrency(category.value)}</strong></div>
                ))}
              </div>
            </>
          )}
        </section>
      </div>

      <div className="dashboard-bottom-grid">
        <section className="dashboard-panel">
          <PanelHeading title="Recent transaction amounts" detail="Latest 7 expenses" />
          {recentAmounts.length === 0 ? <EmptyChart /> : (
            <div className="dashboard-chart bottom-chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={recentAmounts} margin={{ top: 8, right: 2, left: -18, bottom: 0 }}>
                  <CartesianGrid stroke="#26364a" strokeDasharray="3 5" vertical={false} />
                  <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: '#8292a8', fontSize: 10 }} dy={7} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fill: '#8292a8', fontSize: 9 }} tickFormatter={compactCurrency} />
                  <Tooltip content={<ChartTooltip amount />} />
                  <Bar dataKey="amount" name="Amount" fill="#368bff" radius={[4, 4, 0, 0]} maxBarSize={24} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="dashboard-panel">
          <PanelHeading title="Flagged for review" detail="Most recent flagged transactions" />
          {flaggedExpenses.length === 0 ? (
            <EmptyChart>{loading ? 'Loading flagged transactions…' : 'No flagged transactions to review.'}</EmptyChart>
          ) : (
            <div className="flagged-list">
              {flaggedExpenses.map((expense) => (
                <div className="flagged-row" key={expense.id}>
                  <span className="flagged-icon"><Flag size={14} /></span>
                  <div className="min-w-0 flex-1"><strong className="truncate">{expense.category || 'Uncategorized'}</strong><span>{dateLabel(expense.created_at)} · {expense.note || 'No note'}</span></div>
                  <strong className="flagged-amount">{currency(expense.amount)}</strong>
                </div>
              ))}
            </div>
          )}
          <button type="button" className="dashboard-text-link" onClick={() => navigate?.('Flagged items')}>View flagged items <span>→</span></button>
        </section>

        <section className="dashboard-panel dashboard-transactions-panel">
          <PanelHeading title="Recent transactions" detail="Latest activity across all members" />
          {expenses.length === 0 && !loading ? <EmptyChart /> : (
            <div className="dashboard-table-wrap">
              <table className="dashboard-table">
                <thead><tr><th>Date</th><th>Description</th><th>Category</th><th className="text-right">Amount</th></tr></thead>
                <tbody>
                  {expenses.slice(0, 5).map((expense) => (
                    <tr key={expense.id}>
                      <td>{dateLabel(expense.created_at)}</td>
                      <td className="transaction-description">{expense.note || expense.category || 'Expense'}</td>
                      <td><span className="transaction-category">{expense.category || 'Other'}</span></td>
                      <td className="text-right font-medium">{currency(expense.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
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
