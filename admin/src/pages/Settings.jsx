import { useCallback, useEffect, useState } from 'react'
import { LogOut, ShieldCheck } from 'lucide-react'
import { Card, Table, EmptyState, PageHeading, Pager, Skeleton, Avatar } from '../components/ui'
import { fetchAdminsPage, PAGE_SIZE } from '../lib/adminApi'

export default function AdminSettings({ notify, signOut }) {
  const [page, setPage] = useState(0)
  const [admins, setAdmins] = useState([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const load = useCallback(async () => {
    setLoading(true)
    try {
      const result = await fetchAdminsPage({ limit: PAGE_SIZE, offset: page * PAGE_SIZE })
      setAdmins(result?.items ?? [])
      setTotal(Number(result?.total ?? 0))
    } catch (error) {
      notify(error.message || 'Could not load administrators.', 'error')
    } finally {
      setLoading(false)
    }
  }, [notify, page])
  useEffect(() => { load() }, [load])

  const columns = [
    { key: 'email', label: 'Administrator', render: (row) => <span className="flex items-center gap-3"><Avatar email={row.email} size="sm" /><span className="font-medium text-ink">{row.email}</span></span> },
    { key: 'created_at', label: 'Admin since', render: (row) => new Date(row.created_at).toLocaleDateString() },
  ]
  return (
    <>
      <PageHeading eyebrow="Workspace" title="Settings" detail="Manage administrator access and your session." />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <Card>
          <div className="mb-5 flex items-center gap-3">
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-violet-100 text-violet-600"><ShieldCheck size={19} /></span>
            <div><h2 className="font-semibold text-ink">Administrators</h2><p className="mt-1 text-xs text-muted">People with permission to access this panel.</p></div>
          </div>
          {loading ? <div className="space-y-3">{[1, 2, 3].map((n) => <Skeleton key={n} className="h-12" />)}</div> : admins.length === 0 ? (
            <EmptyState title="No administrators found" detail="Bootstrap the first admin through the SQL Editor." />
          ) : <Table columns={columns} rows={admins} />}
          {!loading && <Pager page={page} total={total} pageSize={PAGE_SIZE} onChange={setPage} />}
        </Card>
        <Card className="h-fit">
          <h2 className="font-semibold text-ink">Your session</h2>
          <p className="mt-2 text-sm leading-6 text-muted">Sign out to end this administrator session on this device.</p>
          <button type="button" onClick={signOut} className="button-secondary mt-5 w-full"><LogOut size={16} /> Sign out</button>
        </Card>
      </div>
    </>
  )
}
