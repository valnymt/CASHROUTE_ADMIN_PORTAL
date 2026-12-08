import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Badge, Button, ErrorBlock, FilterDropdown, LoadingBlock, PageHeader, SearchInput, StatusBadge } from '@/components/ui'
import { DataTable, RowLink } from '@/components/ui/DataTable'
import { DatePicker } from '@/components/ui/DatePicker'
import { exportCsv, exportExcel } from '@/lib/export'
import { fmtDate, fmtMoney } from '@/lib/format'
import { branchScope } from '@/lib/scope'
import { api } from '@/services/api'
import { useAuth } from '@/store/auth'
import { LIVE_STATUS_OPTIONS, useApi } from '@/store/data'
import type { CashRequest } from '@/types'

type Result = 'all' | 'on' | 'late'

/** Request history with delivery results for completed trips. */
export default function History() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { data: requests, error, reload } = useApi(() => api.requests.list(), [], LIVE_STATUS_OPTIONS)
  const { data: trips, error: tripError, reload: reloadTrips } = useApi(() => api.trips.list(), [], LIVE_STATUS_OPTIONS)
  const tripById = useMemo(() => new Map(trips?.map(trip => [trip.id, trip])), [trips])
  const { data: branches } = useApi(() => api.branches.list())
  const { data: teams } = useApi(() => api.teams.list(), [], LIVE_STATUS_OPTIONS)
  // Branch Makers / Checkers see only their own branch's trips.
  const scope = branches ? branchScope(user, branches) : undefined
  // Reports can deep-link into this page with ?q=&from=&to=&result=&dow= preset.
  // dow is 0 (Mon) … 4 (Fri); -1 means "any day".
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState(params.get('q') ?? '')
  const [result, setResult] = useState<Result>((params.get('result') as Result) || 'all')
  const [from, setFrom] = useState(params.get('from') ?? '')
  const [to, setTo] = useState(params.get('to') ?? '')
  const [branch, setBranch] = useState(params.get('branch') ?? '')
  const [team, setTeam] = useState(params.get('team') ?? '')
  const [type, setType] = useState(params.get('type') ?? '')
  const [status, setStatus] = useState(params.get('status') ?? '')
  const dow = Number(params.get('dow') ?? -1)
  const historyDate = (request: CashRequest) => tripById.get(request.id)?.date ?? request.createdAt.slice(0, 10)

  const branchName = (id: string) => branches?.find((b) => b.id === id)?.name.replace(' Branch', '') ?? id
  const teamName = (id: string | null) => teams?.find((t) => t.id === id)?.name ?? id ?? 'Unassigned'

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return (requests ?? [])
      .filter((t) => scope === null || t.branchId === scope)
      .filter(r => (!branch || r.branchId === branch) && (!team || r.teamId === team) &&
        (!type || r.type === type) && (!status || r.status === status))
      .filter(r => (!from || historyDate(r) >= from) && (!to || historyDate(r) <= to))
      .filter(r => dow < 0 || (new Date(`${historyDate(r)}T00:00:00`).getDay() + 6) % 7 === dow)
      .filter(r => {
        const completedTrip = tripById.get(r.id)
        return result === 'all' || (completedTrip && (result === 'on' ? completedTrip.onTime : !completedTrip.onTime))
      })
      .filter((t) => !s || `${t.id} ${branchName(t.branchId)} ${teamName(t.teamId)} ${t.type}`.toLowerCase().includes(s))
      .sort((a, b) => historyDate(b).localeCompare(historyDate(a)) || b.id.localeCompare(a.id))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requests, tripById, q, result, from, to, branches, teams, scope, branch, team, type, status])

  const hasFilters = Boolean(q || from || to || branch || team || type || status || result !== 'all' || dow >= 0)
  const openTrip = (trip: CashRequest) => {
    const filters = new URLSearchParams()
    if (q) filters.set('q', q)
    if (from) filters.set('from', from)
    if (to) filters.set('to', to)
    if (result !== 'all') filters.set('result', result)
    if (dow >= 0) filters.set('dow', String(dow))
    if (branch) filters.set('branch', branch)
    if (team) filters.set('team', team)
    if (type) filters.set('type', type)
    if (status) filters.set('status', status)
    navigate(`/${trip.teamId || trip.status === 'Completed' ? 'reports' : 'requests'}/${trip.id}`, { state: { historySearch: `?${filters}` } })
  }

  const exportRows = (format: 'csv' | 'excel') => {
    const headers = ['Request', 'Date', 'Branch', 'Type', 'Team', 'Amount', 'Currency', 'Status', 'Duration (min)', 'Result']
    const data = rows.map(r => {
      const trip = tripById.get(r.id)
      return [r.id, historyDate(r), branchName(r.branchId), r.type, teamName(r.teamId), r.amount,
        r.currency, r.status, trip?.durationMin ?? '', trip ? (trip.onTime ? 'On time' : 'Late') : '']
    })
    if (format === 'csv') exportCsv('cashroute-request-history.csv', headers, data)
    else exportExcel('cashroute-request-history.xls', 'Request history', headers, data)
  }

  return (
    <>
      <PageHeader title="Trip History"
        subtitle={requests && branches ? `${rows.length} ${rows.length === 1 ? 'request' : 'requests'}` : undefined}
        actions={<>
          <Button variant="ghost" size="sm" disabled={!rows.length} onClick={() => exportRows('csv')}>Export CSV</Button>
          <Button variant="ghost" size="sm" disabled={!rows.length} onClick={() => exportRows('excel')}>Export Excel</Button>
        </>}
      />
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-ink-9 bg-white/75 p-3">
        <SearchInput value={q} onChange={setQ} placeholder="Search request, branch, team…" className="xl:w-[300px]" />
        <FilterDropdown label="Branch" value={branch} onChange={setBranch} defaultValue=""
          options={[{ value: '', label: 'All branches' }, ...(branches ?? []).filter(b => !scope || b.id === scope).map(b => ({ value: b.id, label: b.name }))]} />
        <FilterDropdown label="Team" value={team} onChange={setTeam} defaultValue=""
          options={[{ value: '', label: 'All teams' }, ...(teams ?? []).map(t => ({ value: t.id, label: t.name }))]} />
        <FilterDropdown label="Type" value={type} onChange={setType} defaultValue=""
          options={[{ value: '', label: 'All types' }, ...['Deposit', 'Withdrawal'].map(value => ({ value, label: value }))]} />
        <FilterDropdown label="Status" value={status} onChange={setStatus} defaultValue=""
          options={[{ value: '', label: 'All statuses' }, ...['Pending', 'Approved', 'Assigned', 'In Transit', 'Completed', 'Rejected', 'Cancelled'].map(value => ({ value, label: value }))]} />
        <FilterDropdown
          label="Result"
          value={result}
          onChange={setResult}
          defaultValue="all"
          options={[
            { value: 'all', label: 'Any result' },
            { value: 'on', label: 'On time' },
            { value: 'late', label: 'Late' },
          ]}
        />
        <div className="flex items-center gap-2">
          <DatePicker placeholder="From date" value={from} onChange={setFrom} max={to || undefined} rangeStart={from} rangeEnd={to} />
          <span className="text-[12px] text-ink-60">to</span>
          <DatePicker placeholder="To date" value={to} onChange={setTo} min={from || undefined} rangeStart={from} rangeEnd={to} />
        </div>
        {hasFilters && (
          <Button variant="ghost" size="sm" onClick={() => {
            setQ('')
            setFrom('')
            setTo('')
            setResult('all')
            setBranch('')
            setTeam('')
            setType('')
            setStatus('')
            setParams({}, { replace: true })
          }}>Clear filters</Button>
        )}
      </div>

      {error || tripError ? (
        <ErrorBlock error={error ?? tripError!} onRetry={() => { reload(); reloadTrips() }} />
      ) : !requests || !trips || !branches || !teams ? (
        <LoadingBlock />
      ) : (
        <DataTable
          rows={rows}
          rowKey={(t: CashRequest) => t.id}
          onRowClick={openTrip}
          empty={hasFilters ? 'No requests match these filters.' : 'No requests yet.'}
          // The whole log scrolls inside this card; the header row stays visible.
          maxHeight="calc(100dvh - 300px)"
          columns={[
            { header: 'Request', cell: (t) => <span className="font-bold">{t.id}</span>, primary: true },
            { header: 'Date', cell: (t) => fmtDate(historyDate(t)) },
            { header: 'Branch', cell: (t) => branchName(t.branchId) },
            { header: 'Type', cell: (t) => <Badge tone={t.type === 'Deposit' ? 'periwinkle' : 'neutral'}>{t.type}</Badge> },
            { header: 'Team', cell: (t) => teamName(t.teamId) },
            { header: 'Amount', cell: (t) => fmtMoney(t.amount, t.currency) },
            { header: 'Status', cell: t => <StatusBadge status={t.status} /> },
            { header: 'Duration', cell: t => {
              const trip = tripById.get(t.id)
              return trip ? `${trip.durationMin} min` : '—'
            } },
            { header: 'Result', cell: t => {
              const trip = tripById.get(t.id)
              return trip ? <Badge tone={trip.onTime ? 'lime' : 'danger'}>{trip.onTime ? 'On time' : 'Late'}</Badge> : '—'
            } },
          ]}
          action={(t) => <RowLink onClick={() => openTrip(t)}>View details</RowLink>}
        />
      )}
    </>
  )
}
