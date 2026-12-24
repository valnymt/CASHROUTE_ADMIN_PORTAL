import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button, ErrorBlock, FilterDropdown, LoadingBlock, PageHeader, SearchInput, StatusBadge } from '@/components/ui'
import { IconDownload } from '@/components/icons'
import { DataTable, RowLink } from '@/components/ui/DataTable'
import { DatePicker } from '@/components/ui/DatePicker'
import { exportCsv, exportExcel } from '@/lib/export'
import { fmtDate, fmtMoney } from '@/lib/format'
import { branchScope } from '@/lib/scope'
import { api } from '@/services/api'
import { useAuth } from '@/store/auth'
import { LIVE_STATUS_OPTIONS, useApi } from '@/store/data'
import { portalApi, type PortalHistoryRow } from '@/services/httpApi'

type Result = 'all' | 'on' | 'late'

/** Request history with delivery results for completed trips. */
export default function History() {
  const navigate = useNavigate()
  const { user } = useAuth()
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
  const { data, loading, error, reload } = useApi(
    () => portalApi.history({ q: q.trim(), result, from, to, branch, team, type, status, dow: dow >= 0 ? String(dow) : '' }),
    [q, result, from, to, branch, team, type, status, dow], LIVE_STATUS_OPTIONS,
  )
  const rows = data ?? []

  const hasFilters = Boolean(q || from || to || branch || team || type || status || result !== 'all' || dow >= 0)
  const openTrip = (trip: PortalHistoryRow) => {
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
    navigate(`/${trip.hasTrip ? 'reports' : 'requests'}/${trip.id}`, { state: { historySearch: `?${filters}` } })
  }

  const exportRows = (format: 'csv' | 'excel') => {
    const headers = ['Request', 'Date', 'Branch', 'Type', 'Team', 'Amount', 'Currency', 'Status', 'Duration (min)', 'Result']
    const data = rows.map(r => [r.id, r.date, r.branchName, r.type, r.teamName ?? 'Unassigned', r.amount,
    r.currency, r.status, r.durationMin ?? '', r.onTime === null ? '' : r.onTime ? 'On time' : 'Late'])
    if (format === 'csv') exportCsv('cashroute-request-history.csv', headers, data)
    else exportExcel('cashroute-request-history.xls', 'Request history', headers, data)
  }

  return (
    <>
      <PageHeader title="Trip History"
        subtitle={data && !loading ? `${rows.length} ${rows.length === 1 ? 'request' : 'requests'}` : undefined}
        actions={<>
          <Button variant="ghost" disabled={loading || !rows.length} onClick={() => exportRows('csv')}>
            <IconDownload className="size-4" /> Export CSV
          </Button>
          <Button variant="ghost" disabled={loading || !rows.length} onClick={() => exportRows('excel')}>
            <IconDownload className="size-4" /> Export Excel
          </Button>
        </>}
      />
      <div className="flex flex-col gap-3 rounded-2xl border border-ink-9 bg-white/75 p-3">
        <div className="grid grid-cols-1 items-center gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto]">
          <SearchInput value={q} onChange={setQ} placeholder="Search request, branch, team…" className="w-full" />
          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
            <DatePicker placeholder="From date" value={from} onChange={setFrom} max={to || undefined} rangeStart={from} rangeEnd={to} fullWidth />
            <span className="text-[12px] text-ink-60">to</span>
            <DatePicker placeholder="To date" value={to} onChange={setTo} min={from || undefined} rangeStart={from} rangeEnd={to} fullWidth />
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
        <div className="grid grid-cols-2 items-center gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <FilterDropdown label="Branch" value={branch} onChange={setBranch} defaultValue="" fullWidth
            options={[{ value: '', label: 'All branches' }, ...(branches ?? []).filter(b => !scope || b.id === scope).map(b => ({ value: b.id, label: b.name }))]} />
          <FilterDropdown label="Team" value={team} onChange={setTeam} defaultValue="" fullWidth
            options={[{ value: '', label: 'All teams' }, ...(teams ?? []).map(t => ({ value: t.id, label: t.name }))]} />
          <FilterDropdown label="Type" value={type} onChange={setType} defaultValue="" fullWidth
            options={[{ value: '', label: 'All types' }, ...['Deposit', 'Withdrawal'].map(value => ({ value, label: value }))]} />
          <FilterDropdown label="Status" value={status} onChange={setStatus} defaultValue="" fullWidth
            options={[{ value: '', label: 'All statuses' }, ...['Pending', 'Approved', 'Assigned', 'In Transit', 'Completed', 'Rejected', 'Cancelled'].map(value => ({ value, label: value }))]} />
          <FilterDropdown
            label="Result"
            value={result}
            onChange={setResult}
            defaultValue="all"
            fullWidth
            options={[
              { value: 'all', label: 'Any result' },
              { value: 'on', label: 'On time' },
              { value: 'late', label: 'Late' },
            ]}
          />
        </div>
      </div>

      {error ? (
        <ErrorBlock error={error} onRetry={reload} />
      ) : loading || !data || !branches || !teams ? (
        <LoadingBlock />
      ) : (
        <DataTable
          rows={rows}
          rowKey={(t: PortalHistoryRow) => t.id}
          onRowClick={openTrip}
          empty={hasFilters ? 'No requests match these filters.' : 'No requests yet.'}
          // The whole log scrolls inside this card; the header row stays visible.
          maxHeight="calc(100dvh - 300px)"
          columns={[
            { header: 'Request', cell: (t) => <span className="font-bold">{t.id}</span>, className: 'text-left align-middle', primary: true },
            { header: 'Date', cell: (t) => fmtDate(t.date), className: 'text-left align-middle' },
            { header: 'Branch', cell: (t) => t.branchName, className: 'text-left align-middle' },
            { header: 'Type', cell: (t) => <StatusBadge status={t.type} />, className: 'text-left align-middle' },
            { header: 'Team', cell: (t) => t.teamName ?? 'Unassigned', className: 'text-left align-middle' },
            { header: 'Amount', cell: (t) => fmtMoney(t.amount, t.currency), className: 'text-left align-middle' },
            { header: 'Status', cell: t => <StatusBadge status={t.status} />, className: 'text-left align-middle' },
            { header: 'Duration', cell: t => { return t.durationMin === null ? '—' : `${t.durationMin} min` }, className: 'text-left align-middle' },
            { header: 'Result', cell: t => { return t.onTime === null ? '—' : <StatusBadge status={t.onTime ? 'On time' : 'Late'} /> }, className: 'text-left align-middle' },
          ]}
          action={(t) => <RowLink onClick={() => openTrip(t)}>View details</RowLink>}
        />
      )}
    </>
  )
}
