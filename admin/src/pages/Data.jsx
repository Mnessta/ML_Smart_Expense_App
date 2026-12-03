import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, Download, FolderClosed } from 'lucide-react'
import { Card, EmptyState, PageHeading, Pager, ProgressRing, Skeleton, Tag } from '../components/ui'
import { fetchAllExpenses, fetchDashboardStats, fetchExpenseMonths, fetchExpensePage, PAGE_SIZE } from '../lib/adminApi'
import { downloadCsv } from '../lib/csv'

const amount = (value) => Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })
const monthTitle = (year, month) => new Date(year, month - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
const monthRange = (year, month) => ({
  from: new Date(year, month - 1, 1).toISOString(),
  to: new Date(year, month, 1).toISOString(),
})

export default function Data({ notify }) {
  const [stats, setStats] = useState(null)
  const [months, setMonths] = useState([])
  const [monthTotal, setMonthTotal] = useState(0)
  const [folderPage, setFolderPage] = useState(0)
  const [selected, setSelected] = useState(null)
  const [records, setRecords] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(0)
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState(false)

  const loadFolders = useCallback(async () => {
    setLoading(true)
    try {
      const [dashboard, folders] = await Promise.all([
        fetchDashboardStats(),
        fetchExpenseMonths({ limit: PAGE_SIZE, offset: folderPage * PAGE_SIZE }),
      ])
      setStats(dashboard)
      setMonths(folders?.items ?? [])
      setMonthTotal(Number(folders?.total ?? 0))
    } catch (error) {
      notify(error.message || 'Could not load data reports.', 'error')
    } finally {
      setLoading(false)
    }
  }, [folderPage, notify])
  useEffect(() => { loadFolders() }, [loadFolders])

  const loadFolder = useCallback(async () => {
    if (!selected) return
    setLoading(true)
    try {
      const range = monthRange(selected.year, selected.month)
      const result = await fetchExpensePage({ limit: PAGE_SIZE, offset: page * PAGE_SIZE, ...range })
      setRecords(result?.items ?? [])
      setTotal(Number(result?.total ?? 0))
    } catch (error) {
      notify(error.message || 'Could not open this report folder.', 'error')
    } finally {
      setLoading(false)
    }
  }, [notify, page, selected])
  useEffect(() => { loadFolder() }, [loadFolder])

  const exportFolder = async () => {
    if (!selected) return
    setExporting(true)
    try {
      const range = monthRange(selected.year, selected.month)
      const rows = await fetchAllExpenses(range)
      downloadCsv(`expenses-${selected.year}-${String(selected.month).padStart(2, '0')}.csv`, rows)
      notify(`Exported ${rows.length} expense records.`)
    } catch (error) {
      notify(error.message || 'Could not export this folder.', 'error')
    } finally {
      setExporting(false)
    }
  }

  const backToFolders = () => {
    setSelected(null)
    setPage(0)
  }

  return (
    <>
      <PageHeading
        eyebrow="Storage"
        title={selected ? monthTitle(selected.year, selected.month) : 'Data & reports'}
        detail={selected ? `${total.toLocaleString()} expense records in this monthly folder.` : 'Browse monthly records and export reports.'}
        actions={selected && (
          <div className="flex gap-2">
            <button type="button" onClick={backToFolders} className="button-secondary"><ArrowLeft size={16} /> Folders</button>
            <button type="button" disabled={exporting || total === 0} onClick={exportFolder} className="button-primary"><Download size={16} />{exporting ? 'Exporting…' : 'Export CSV'}</button>
          </div>
        )}
      />
      {!selected ? (
        <div className="grid gap-5 xl:grid-cols-[310px_minmax(0,1fr)]">
          <Card className="grid place-items-center text-center">
            <div>
              <h2 className="mb-1 font-semibold text-ink">Sync status</h2>
              <p className="mb-4 text-xs text-muted">Based on all expense records</p>
              {loading ? <Skeleton className="mx-auto h-36 w-36 rounded-full" /> : <ProgressRing value={stats?.synced_percent || 0} label="Synced records" />}
              <p className="mt-3 text-sm text-muted">{loading ? 'Loading records…' : `${Number(stats?.synced_percent || 0).toFixed(1)}% of expense records synced`}</p>
            </div>
          </Card>
          <Card>
            <div className="mb-5 flex items-center justify-between">
              <div><h2 className="font-semibold text-ink">Folders by month</h2><p className="mt-1 text-xs text-muted">Select a folder to browse its records.</p></div>
              <Tag>{monthTotal} months</Tag>
            </div>
            {loading ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{[1, 2, 3].map((n) => <Skeleton key={n} className="h-24" />)}</div>
            ) : months.length === 0 ? (
              <EmptyState title="No expense records yet" detail="Monthly folders will appear when members add expenses." />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {months.map((folder) => (
                  <Card key={`${folder.year}-${folder.month}`} className="cursor-pointer !rounded-2xl !bg-violet-50/70 !p-4 hover:!bg-violet-100/80">
                    <button type="button" onClick={() => { setSelected({ year: Number(folder.year), month: Number(folder.month) }); setPage(0) }} className="flex w-full items-center gap-3 text-left">
                      <span className="grid h-11 w-11 place-items-center rounded-2xl bg-white text-violet-500 shadow-sm"><FolderClosed size={19} /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-ink">{monthTitle(Number(folder.year), Number(folder.month))}</span>
                        <span className="mt-1 block text-xs text-muted">{Number(folder.expense_count).toLocaleString()} records · {Number(folder.synced_count).toLocaleString()} synced</span>
                      </span>
                    </button>
                  </Card>
                ))}
              </div>
            )}
            {!loading && monthTotal > PAGE_SIZE && (
              <Pager page={folderPage} total={monthTotal} pageSize={PAGE_SIZE} onChange={setFolderPage} />
            )}
          </Card>
        </div>
      ) : (
        <Card>
          {loading ? <div className="space-y-3">{[1, 2, 3, 4].map((n) => <Skeleton key={n} className="h-12" />)}</div> : records.length === 0 ? (
            <EmptyState title="No records in this folder" />
          ) : (
            <>
              <div className="divide-y divide-violet-50">
                {records.map((expense) => (
                  <div key={expense.id} className="flex flex-wrap items-center gap-3 py-3">
                    <span className="grid h-9 w-9 place-items-center rounded-xl bg-violet-50 text-violet-600"><FolderClosed size={16} /></span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-ink">{expense.category}</p>
                      <p className="max-w-lg truncate text-xs text-muted">{expense.note || 'No note'} · {new Date(expense.created_at).toLocaleString()}</p>
                    </div>
                    {expense.flagged && <Tag tone={4}>Flagged</Tag>}
                    <span className="text-sm font-semibold text-ink">{amount(expense.amount)}</span>
                  </div>
                ))}
              </div>
              <Pager page={page} total={total} pageSize={PAGE_SIZE} onChange={setPage} />
            </>
          )}
        </Card>
      )}
    </>
  )
}
