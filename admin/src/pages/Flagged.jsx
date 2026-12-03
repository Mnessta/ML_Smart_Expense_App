import { useCallback, useEffect, useState } from 'react'
import { Check, Flag, FolderClosed, Pencil, Search, X } from 'lucide-react'
import { Card, EmptyState, PageHeading, Pager, Skeleton, Tag, Tabs } from '../components/ui'
import { fetchCategories, fetchDashboardStats, fetchExpensePage, PAGE_SIZE } from '../lib/adminApi'
import { getSupabase } from '../lib/supabase'
import { useDebouncedValue } from '../hooks/useDebouncedValue'

const amount = (value) => Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })
const relativeTime = (value) => {
  const minutes = Math.max(1, Math.floor((Date.now() - new Date(value).getTime()) / 60000))
  return minutes < 60 ? `${minutes}m ago` : minutes < 1440 ? `${Math.floor(minutes / 60)}h ago` : `${Math.floor(minutes / 1440)}d ago`
}

export default function Flagged({ notify }) {
  const [filter, setFilter] = useState('all')
  const [category, setCategory] = useState(null)
  const [searchText, setSearchText] = useState('')
  const search = useDebouncedValue(searchText)
  const [page, setPage] = useState(0)
  const [items, setItems] = useState([])
  const [total, setTotal] = useState(0)
  const [categories, setCategories] = useState([])
  const [largeThreshold, setLargeThreshold] = useState(0)
  const [loading, setLoading] = useState(true)
  const [editingId, setEditingId] = useState(null)
  const [draft, setDraft] = useState('')
  const [savingId, setSavingId] = useState(null)
  const [updatingId, setUpdatingId] = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const result = await fetchExpensePage({
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
        search,
        filter,
        category,
        largeThreshold,
      })
      setItems(result?.items ?? [])
      setTotal(Number(result?.total ?? 0))
    } catch (error) {
      notify(error.message || 'Could not load expenses.', 'error')
    } finally {
      setLoading(false)
    }
  }, [category, filter, largeThreshold, notify, page, search])

  useEffect(() => { setPage(0) }, [filter, category, search])
  useEffect(() => { load() }, [load])
  useEffect(() => {
    Promise.all([fetchCategories(), fetchDashboardStats()])
      .then(([categoryRows, stats]) => {
        setCategories(categoryRows)
        setLargeThreshold(Number(stats?.average_expense || 0) * 2)
      })
      .catch((error) => notify(error.message || 'Could not load expense filters.', 'error'))
  }, [notify])

  const toggleFlag = async (expense) => {
    const next = !expense.flagged
    setItems((current) => current.map((row) => row.id === expense.id ? { ...row, flagged: next } : row))
    setUpdatingId(expense.id)
    try {
      const { error } = await getSupabase().from('expenses')
        .update({ flagged: next, updated_at: new Date().toISOString() })
        .eq('id', expense.id)
      if (error) throw error
      notify(next ? 'Expense flagged.' : 'Flag removed.')
      if (filter === 'flagged' && !next) await load()
    } catch (error) {
      setItems((current) => current.map((row) => row.id === expense.id ? { ...row, flagged: !next } : row))
      notify(error.message || 'Could not update the flag.', 'error')
    } finally {
      setUpdatingId(null)
    }
  }

  const saveNote = async (expense) => {
    const previous = expense.note
    setItems((current) => current.map((row) => row.id === expense.id ? { ...row, note: draft } : row))
    setSavingId(expense.id)
    try {
      const { error } = await getSupabase().from('expenses')
        .update({ note: draft, updated_at: new Date().toISOString() })
        .eq('id', expense.id)
      if (error) throw error
      setEditingId(null)
      notify('Expense note updated.')
    } catch (error) {
      setItems((current) => current.map((row) => row.id === expense.id ? { ...row, note: previous } : row))
      notify(error.message || 'Could not update the note.', 'error')
    } finally {
      setSavingId(null)
    }
  }

  return (
    <>
      <PageHeading eyebrow="Review" title="Flagged items" detail="Search, annotate, and triage expenses across your members." />
      <div className="grid gap-5 2xl:grid-cols-[minmax(0,1fr)_280px]">
        <div className="space-y-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <Tabs items={[
              { value: 'all', label: 'All' },
              { value: 'flagged', label: 'Flagged' },
              { value: 'large', label: 'Large' },
              { value: 'recent', label: 'Recent' },
            ]} value={filter} onChange={setFilter} label="Expense filters" />
            <label className="relative block w-full lg:max-w-xs">
              <span className="sr-only">Search expenses</span>
              <Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input value={searchText} onChange={(event) => setSearchText(event.target.value)} placeholder="Search category or note" className="input-control !mt-0 !pl-10" />
            </label>
          </div>
          {category && <div className="flex items-center gap-2 text-sm text-muted">Category filter: <Tag>{category}</Tag><button type="button" aria-label="Clear category filter" onClick={() => setCategory(null)} className="rounded-full p-1 hover:bg-violet-100"><X size={15} /></button></div>}
          {loading ? (
            <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">{Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="h-52 rounded-3xl" />)}</div>
          ) : items.length === 0 ? (
            <Card><EmptyState title="No expenses match these filters" detail="Try changing the search or selecting another tab." /></Card>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
              {items.map((expense, index) => (
                <Card key={expense.id} className="flex min-h-52 flex-col">
                  <div className="flex items-start justify-between gap-3">
                    <Tag tone={index}>{expense.category}</Tag>
                    <button
                      type="button"
                      aria-label={expense.flagged ? 'Unflag expense' : 'Flag expense'}
                      disabled={updatingId === expense.id}
                      onClick={() => toggleFlag(expense)}
                      className="rounded-xl p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-500"
                    >
                      <Flag size={18} className={expense.flagged ? 'fill-rose-100 text-rose-500' : ''} />
                    </button>
                  </div>
                  <p className="mt-2 text-2xl font-semibold tracking-tight text-ink">{amount(expense.amount)}</p>
                  <div className="mt-2 min-h-12 flex-1">
                    {editingId === expense.id ? (
                      <div className="space-y-2">
                        <label className="sr-only" htmlFor={`note-${expense.id}`}>Edit expense note</label>
                        <textarea id={`note-${expense.id}`} rows="2" value={draft} onChange={(event) => setDraft(event.target.value)} className="input-control !mt-0 resize-y !px-3 !py-2" />
                        <div className="flex justify-end gap-1">
                          <button type="button" aria-label="Cancel note edit" onClick={() => setEditingId(null)} className="rounded-lg p-2 text-muted hover:bg-violet-50"><X size={15} /></button>
                          <button type="button" aria-label="Save note" disabled={savingId === expense.id} onClick={() => saveNote(expense)} className="rounded-lg p-2 text-violet-600 hover:bg-violet-50 disabled:opacity-50"><Check size={15} /></button>
                        </div>
                      </div>
                    ) : (
                      <button type="button" onClick={() => { setEditingId(expense.id); setDraft(expense.note || '') }} className="group flex w-full items-start gap-2 text-left text-sm text-muted">
                        <span className="line-clamp-2 flex-1">{expense.note || 'Add a note…'}</span><Pencil size={14} className="mt-0.5 shrink-0 opacity-50 group-hover:opacity-100" />
                      </button>
                    )}
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-violet-50 pt-3 text-xs text-muted">
                    <span>{relativeTime(expense.created_at)}</span>
                    {expense.flagged && <Tag tone={4}>Flagged</Tag>}
                  </div>
                </Card>
              ))}
            </div>
          )}
          {!loading && <Pager page={page} total={total} pageSize={PAGE_SIZE} onChange={setPage} />}
        </div>
        <Card className="h-fit">
          <div className="mb-1 flex items-center gap-2"><FolderClosed size={18} className="text-violet-500" /><h2 className="font-semibold text-ink">Collections</h2></div>
          <p className="mb-4 text-xs text-muted">Filter by expense category.</p>
          <div className="space-y-2">
            <button type="button" onClick={() => setCategory(null)} className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-sm transition ${category === null ? 'bg-violet-100 text-violet-800' : 'text-slate-600 hover:bg-violet-50'}`}>
              <FolderClosed size={16} /><span className="flex-1">All categories</span>
            </button>
            {categories.map((item, index) => (
              <button key={item.category} type="button" onClick={() => setCategory(category === item.category ? null : item.category)} className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-sm transition ${category === item.category ? 'bg-violet-100 text-violet-800' : 'text-slate-600 hover:bg-violet-50'}`}>
                <FolderClosed size={16} className={['text-violet-500', 'text-pink-500', 'text-sky-500', 'text-emerald-500', 'text-amber-500'][index % 5]} />
                <span className="flex-1 truncate">{item.category}</span>
                <span className="text-xs text-muted">{Number(item.expense_count).toLocaleString()}</span>
              </button>
            ))}
            {categories.length === 0 && <p className="py-4 text-center text-sm text-muted">No categories yet.</p>}
          </div>
        </Card>
      </div>
    </>
  )
}
