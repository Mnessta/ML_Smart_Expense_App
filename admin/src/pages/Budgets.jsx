import { useCallback, useEffect, useState } from 'react'
import { Search, Wallet } from 'lucide-react'
import { Card, Table, EmptyState, PageHeading, Pager, Skeleton, Tag } from '../components/ui'
import { fetchBudgetsPage, PAGE_SIZE } from '../lib/adminApi'
import { useDebouncedValue } from '../hooks/useDebouncedValue'

const amount = (value) => Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })

export default function Budgets({ notify }) {
  const [text, setText] = useState('')
  const search = useDebouncedValue(text)
  const [page, setPage] = useState(0)
  const [items, setItems] = useState([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const result = await fetchBudgetsPage({ limit: PAGE_SIZE, offset: page * PAGE_SIZE, search })
      setItems(result?.items ?? [])
      setTotal(Number(result?.total ?? 0))
    } catch (error) {
      notify(error.message || 'Could not load budgets.', 'error')
    } finally {
      setLoading(false)
    }
  }, [notify, page, search])
  useEffect(() => { setPage(0) }, [search])
  useEffect(() => { load() }, [load])

  const columns = [
    { key: 'email', label: 'Member', render: (row) => <span className="block max-w-[220px] truncate font-medium text-ink">{row.email || 'Unknown member'}</span> },
    { key: 'category', label: 'Category', render: (row) => <Tag>{row.category}</Tag> },
    { key: 'limit_amount', label: 'Limit', render: (row) => amount(row.limit_amount) },
    {
      key: 'spent',
      label: 'Spent / status',
      render: (row) => {
        const ratio = row.limit_amount > 0 ? Number(row.spent) / Number(row.limit_amount) : 0
        const exceeded = ratio > 1
        return (
          <div className="min-w-36">
            <div className="mb-1 flex justify-between gap-2 text-xs"><span className="font-medium text-ink">{amount(row.spent)}</span><span className={exceeded ? 'text-rose-600' : 'text-muted'}>{Math.round(ratio * 100)}%</span></div>
            <div className="h-2 overflow-hidden rounded-full bg-violet-100"><div className={`h-full rounded-full ${exceeded ? 'bg-rose-400' : 'bg-violet-400'}`} style={{ width: `${Math.min(100, Math.max(0, ratio * 100))}%` }} /></div>
          </div>
        )
      },
    },
    { key: 'period_start', label: 'Period', render: (row) => <span className="whitespace-nowrap text-xs text-muted">{row.period_start} – {row.period_end}</span> },
  ]

  return (
    <>
      <PageHeading eyebrow="Planning" title="Budgets" detail="Compare each member’s budget limit with actual category spending." />
      <Card>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-violet-100 text-violet-600"><Wallet size={19} /></span>
            <div><h2 className="font-semibold text-ink">All member budgets</h2><p className="mt-1 text-xs text-muted">{total.toLocaleString()} budgets across all members</p></div>
          </div>
          <label className="relative block w-full sm:max-w-xs">
            <span className="sr-only">Search budgets by email or category</span>
            <Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input value={text} onChange={(event) => setText(event.target.value)} placeholder="Search member or category" className="input-control !mt-0 !pl-10" />
          </label>
        </div>
        {loading ? <div className="space-y-3">{[1, 2, 3, 4].map((n) => <Skeleton key={n} className="h-12" />)}</div> : items.length === 0 ? (
          <EmptyState title="No budgets found" detail="Budgets will appear here as members create them." />
        ) : <Table columns={columns} rows={items} />}
        {!loading && <Pager page={page} total={total} pageSize={PAGE_SIZE} onChange={setPage} />}
      </Card>
    </>
  )
}
