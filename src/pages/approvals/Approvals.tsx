import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Badge, ErrorBlock, FilterDropdown, LoadingBlock, PageHeader, SearchInput, StatusBadge } from '@/components/ui'
import { DataTable, RowLink } from '@/components/ui/DataTable'
import { fmtAge, fmtDay, fmtMoney } from '@/lib/format'
import { branchScope } from '@/lib/scope'
import { api } from '@/services/api'
import { portalApi } from '@/services/httpApi'
import { useAuth } from '@/store/auth'
import { LIVE_STATUS_OPTIONS, useApi } from '@/store/data'

type Tab = 'all' | 'pending' | 'approved' | 'assign' | 'reassign' | 'in_transit'

const TABS: Tab[] = [
  'all',
  'pending',
  'approved',
  'assign',
  'reassign',
  'in_transit',
]

/** AP-06 · Pending Approvals. */
export default function Approvals() {
  const { user } = useAuth()
  const isReadOnly = user?.role === 'Super Admin'
  const navigate = useNavigate()
  const { data: branches } = useApi(() => api.branches.list())
  const { data: users } = useApi(() => api.users.list())
  const [params, setParams] = useSearchParams()
  const tab: Tab = TABS.find((t) => t === params.get('tab')) ?? 'all'
  const setTab = (t: Tab) => { setParams({ tab: t }, { replace: true }) }
  const [q, setQ] = useState('')

  const branchShort = (id: string) => branches?.find((b) => b.id === id)?.name.replace(' Branch', '') ?? id
  const creator = (id: string) => (id === user?.id ? `${user.name} (you)` : (users?.find((u) => u.id === id)?.name ?? id))

  // Branch Checkers only see requests from their own branch; Super Admin and HQ see every branch.
  const scope = branches ? branchScope(user, branches) : null

  const { data: approval, error, reload } = useApi(
    () => portalApi.approvals({ q: q.trim(), tab }), [q, tab], LIVE_STATUS_OPTIONS,
  )
  const rows = approval?.rows ?? []
  const counts = approval?.counts ?? { all: 0, pending: 0, approved: 0, assign: 0, reassign: 0, in_transit: 0 }

  return (
    <>
      <PageHeader
        title="Pending Requests"
        subtitle={
          scope
            ? `Review and approve or reject requests from ${branchShort(scope)} branch`
            : 'Review and approve or reject requests created by Makers'
        }
      />
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <SearchInput value={q} onChange={setQ} placeholder="Search request ID or branch…" className="sm:w-[320px]" />
        <FilterDropdown
          label="Status"
          value={tab}
          onChange={setTab}
          defaultValue="all"
          options={[
            { value: 'all', label: `All · ${counts.all}` },
            { value: 'pending', label: `Pending · ${counts.pending}` },
            { value: 'approved', label: `Approved · ${counts.approved}` },
            { value: 'assign', label: `Assign · ${counts.assign}` },
            { value: 'reassign', label: `Reassign · ${counts.reassign}` },
            { value: 'in_transit', label: `In Transit · ${counts.in_transit}` },
          ]}
        />
      </div>

      {error ? (
        <ErrorBlock error={error} onRetry={reload} />
      ) : !approval || !branches ? (
        <LoadingBlock />
      ) : (
        <DataTable
          rows={rows}
          rowKey={(r) => r.id}
          onRowClick={(r) => navigate(`/approvals/${r.id}`)}
          rowClassName={(r) => r.createdBy === user?.id && r.status === 'Pending' && '!bg-lime-28'}
          empty={tab === 'pending' ? 'No requests waiting for approval.' : 'Nothing here yet.'}
          columns={[
            { header: 'Request ID', cell: (r) => <span className="font-bold">{r.id}</span>, primary: true },
            { header: 'Type', cell: (r) => <Badge tone={r.type === 'Deposit' ? 'periwinkle' : 'neutral'}>{r.type}</Badge> },
            { header: 'Branch', cell: (r) => branchShort(r.branchId) },
            { header: 'Amount', cell: (r) => fmtMoney(r.amount, r.currency) },
            { header: 'Requested for', cell: (r) => `${fmtDay(r.date)} · ${r.slot}` },
            { header: 'Created by', cell: (r) => creator(r.createdBy) },
            { header: 'Age', cell: (r) => fmtAge(r.createdAt), hideOnMobile: true },
            { header: 'Status', cell: (r) => <StatusBadge status={r.isReassigned ? 'Reassigned' : r.status} /> },
          ]}
          // action={(r) => (
          //   <RowLink onClick={() => navigate(`/approvals/${r.id}`)}>
          //     {r.status === 'Pending' && r.createdBy !== user?.id ? 'Review ›' : 'View ›'}
          //   </RowLink>
          action={(r) => (
            <RowLink onClick={() => navigate(`/approvals/${r.id}`)}>
              {isReadOnly
                ? 'View ›'
                : r.status === 'Pending' && r.createdBy !== user?.id
                  ? 'Review ›'
                  : 'View ›'}
            </RowLink>
          )}
        />
      )}
    </>
  )
}
