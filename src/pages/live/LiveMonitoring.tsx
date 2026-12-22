import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Badge, Card, ErrorBlock, FilterDropdown, LoadingBlock, statusTone } from '@/components/ui'
import { cn } from '@/lib/cn'
import { fmtAge, fmtDateTime } from '@/lib/format'
import { api } from '@/services/api'
import { portalApi } from '@/services/httpApi'
import { useLiveLocation } from '@/services/useLiveLocation'
import { LIVE_STATUS_OPTIONS, useApi } from '@/store/data'
import type { CashRequest, Team } from '@/types'
import LiveMap from '../../components/LiveMap'
import { remainingRoute } from './remainingRoute'

type Filter = 'all' | 'transit' | 'stale'
type Point = [number, number]
type RoadRoute = { reference: string; planned: boolean; points: Point[] }

export default function LiveMonitoring() {
  const { data: branches } = useApi(() => api.branches.list())
  const { data: teams } = useApi(() => api.teams.list(), [], LIVE_STATUS_OPTIONS)

  const { pathname } = useLocation()
  const [filter, setFilter] = useState<Filter>(() => pathname.endsWith('/stale-gps') ? 'stale' : 'all')
  const [selected, setSelected] = useState<string | null>(null)
  const [mapExpanded, setMapExpanded] = useState(false)
  const mapHeading = useRef<HTMLDivElement>(null)

  const selectTrip = (id: string) => {
    setSelected(id)
    if (window.matchMedia('(max-width: 1023px)').matches && (mapHeading.current?.getBoundingClientRect().top ?? 0) < 0) {
      mapHeading.current?.scrollIntoView({ block: 'start' })
    }
  }
  const { data: requests, error, reload } = useApi(() => portalApi.monitor(filter), [filter], LIVE_STATUS_OPTIONS)
  const [locationChannel, setLocationChannel] = useState<string | null>(null)
  const { connected, fixes } = useLiveLocation(locationChannel)
  const { data: live, error: liveTripsError, reload: reloadLiveTrips } =
    useApi(() => portalApi.live(filter), [filter], { pollMs: connected ? 5_000 : 1_500 })
  useEffect(() => {
    setLocationChannel(live?.locationChannel ?? null)
  }, [live?.locationChannel])
  const liveTrips = live?.trips.flatMap(trip => {
    const fix = fixes.get(trip.id)
    if (!fix || Date.parse(fix.recordedAt) <= Date.parse(trip.lastPingAt ?? '1970-01-01')) return [trip]
    if (filter === 'stale') return Date.now() - Date.parse(fix.recordedAt) < 120_000 ? [] : [trip]
    return [{ ...trip, currentLatitude: fix.latitude, currentLongitude: fix.longitude, lastPingAt: fix.recordedAt }]
  })
  const selectedTrip = selected
    ? liveTrips?.find(trip => trip.id === selected) ?? null
    : liveTrips?.find(trip => trip.status === 'In Transit') ?? liveTrips?.[0] ?? null
  const routePosition: Point | null = selectedTrip?.currentLatitude != null && selectedTrip.currentLongitude != null
    ? [selectedTrip.currentLongitude, selectedTrip.currentLatitude] : null
  const roadRoute = useRef<RoadRoute | null>(null)
  const routeReference = selectedTrip && !selectedTrip.dropoffVerifiedAt ? selectedTrip.id : undefined
  const planned = !selectedTrip?.pickupVerified
  const canRoute = Boolean(routeReference && (planned || routePosition))
  const { data: route, loading: routeLoading, error: routeError, reload: reloadRoute } = useApi(async () => {
    if (!routeReference || (!planned && !routePosition)) return null
    const previous = roadRoute.current
    if (previous?.reference === routeReference && previous.planned === planned
      && (planned || (routePosition && remainingRoute(routePosition, previous.points) !== null))) {
      return previous
    }
    const result = await api.trips.route(routeReference, routePosition?.join(',') ?? '', planned)
    return result ? { reference: routeReference, planned, points: result.geometry.coordinates } : null
  }, [routeReference, canRoute, planned], { pollMs: canRoute && !planned ? 2_500 : undefined })

  useEffect(() => {
    roadRoute.current = route ?? null
  }, [route])

  if (error) return <ErrorBlock error={error} onRetry={reload} />
  if (liveTripsError) return <ErrorBlock error={liveTripsError} onRetry={reloadLiveTrips} />
  if (!requests || !branches || !teams || !live || !liveTrips) return <LoadingBlock />

  const pingTimes = new Map(liveTrips.map(trip => [trip.id, trip.lastPingAt]))
  const { activeCount, staleCount } = live
  const latestPing = liveTrips.reduce((latest, trip) =>
    Date.parse(trip.lastPingAt ?? '') > Date.parse(latest ?? '1970-01-01') ? trip.lastPingAt : latest, live.lastPingAt)
  const remaining = route && route.reference === routeReference && route.planned === planned
    ? (planned ? route.points : routePosition && remainingRoute(routePosition, route.points)) : null
  const branchShort = (id: string) => branches.find((b) => b.id === id)?.name.replace(' Branch', '').replace(' Cash Centre', '') ?? id

  return (
    <div className="grid min-h-0 min-w-0 flex-1 content-start gap-3 sm:gap-5 lg:grid-cols-[minmax(0,65fr)_minmax(280px,35fr)]">
      <Card padded={false} className="flex flex-col p-3 sm:p-[18px] lg:h-[calc(100dvh-122px)] lg:min-h-[420px]">
        <div ref={mapHeading} className="flex scroll-mt-4 flex-wrap items-center justify-between gap-x-3 gap-y-2 px-1 pb-2.5">
          <div>
            <h2 className="text-[16px] font-bold text-ink">Live tracking</h2>
            <p className="text-[11px] text-ink-60">
              {activeCount} in transit · {latestPing ? 'Last GPS ' + agoText(latestPing) : 'Waiting for GPS'}
            </p>
          </div>
          <div className="flex w-full items-center justify-between gap-2 sm:w-auto max-lg:[&_button]:min-h-11">
            <FilterDropdown label="Map filter" value={filter} onChange={setFilter} defaultValue="all" options={[
              { value: 'all', label: 'All · ' + activeCount },
              { value: 'transit', label: 'In Transit · ' + (activeCount - staleCount) },
              { value: 'stale', label: 'Stale GPS · ' + staleCount },
            ]} />
            <button
              type="button"
              aria-controls="live-monitoring-map"
              aria-expanded={mapExpanded}
              onClick={() => setMapExpanded(value => !value)}
              className="min-h-11 rounded-full bg-periwinkle-18 px-3.5 text-xs font-bold text-plum hover:bg-periwinkle-28 lg:hidden"
            >
              {mapExpanded ? 'Shrink map' : 'Expand map'}
            </button>
          </div>
        </div>
        <div
          id="live-monitoring-map"
          className={cn(
            'w-full overflow-hidden rounded-[18px] border border-white/95 sm:rounded-[22px] lg:h-auto lg:min-h-0 lg:flex-1',
            mapExpanded ? 'h-[clamp(18rem,62svh,36rem)]' : 'h-[clamp(13rem,33svh,20rem)]',
          )}
        >
          <LiveMap trips={liveTrips} selectedTrip={selectedTrip}
            routeCoordinates={remaining ?? []} />
        </div>
        <div role="status" className="flex flex-wrap gap-x-4 gap-y-1 px-1 text-xs text-ink-60 not-empty:pt-2">
          {routeReference && !planned && !routePosition && <span>Waiting for driver GPS.</span>}
          {routeReference && canRoute && !routeError && (routeLoading || remaining === null) && <span>Updating route…</span>}
          {routeReference && !routeLoading && !routeError && remaining !== null && (
            <span>{planned ? 'Planned pickup to drop-off route' : remaining.length ? 'Remaining route to drop-off' : 'At the drop-off end of the route'}</span>
          )}
          {routeReference && routeError && <button type="button" className="underline" onClick={reloadRoute}>Road route unavailable. Retry</button>}
        </div>
      </Card>

      <Card padded={false} className="flex min-h-0 flex-col p-3 sm:p-[18px] lg:h-[calc(100dvh-122px)] lg:min-h-[420px]">
        <h2 className="px-1 pb-3 text-[16px] font-bold text-ink">Live status ticker</h2>
        <Ticker requests={requests} teams={teams} pingTimes={pingTimes} selected={selectedTrip?.id ?? null} onSelect={selectTrip} branchShort={branchShort} />
      </Card>
    </div>
  )
}


function routeText(r: CashRequest, branchShort: (id: string) => string) {
  if (r.status === 'Pending') return 'awaiting approval'
  return r.type === 'Deposit' ? `${branchShort(r.branchId)} → HQ` : `HQ → ${branchShort(r.branchId)}`
}

//live status ticker component
function Ticker({
  requests,
  teams,
  pingTimes,
  selected,
  onSelect,
  branchShort,
}: {
  requests: CashRequest[]
  teams: Team[]
  pingTimes: Map<string, string | null>
  selected: string | null
  onSelect: (id: string) => void
  branchShort: (id: string) => string
}) {
  const PAGE_SIZE = 5
  const [page, setPage] = useState(0)

  const items = requests
  const pageCount = Math.max(1, Math.ceil(items.length / PAGE_SIZE))
  const currentPage = Math.min(page, pageCount - 1)

  useEffect(() => {
    if (page !== currentPage) setPage(currentPage)
  }, [page, currentPage])

  const paginatedItems = items.slice(
    currentPage * PAGE_SIZE,
    (currentPage + 1) * PAGE_SIZE,
  )

  if (items.length === 0) {
    return (
      <p className="py-10 text-center text-[12px] text-ink-60">
        Nothing matches this filter.
      </p>
    )
  }

  return (
    <>
      <ul className="-mx-1 min-h-0 flex-1 divide-y divide-ink-9 overflow-y-auto">
        {paginatedItems.map((r) => {
          const team = teams.find((t) => t.id === r.teamId)
          const stale = r.gpsStale === true
          const onMap = r.status === 'In Transit' || r.status === 'Assigned'
          const event = r.timeline.at(-1)
          const lastPing = pingTimes.get(r.id)

          const sub =
            r.status === 'Pending'
              ? `Created by ${r.timeline[0]?.by.replace(/(\w+) (\w)\w*/, '$1 $2.')}`
              : r.status === 'Assigned'
                ? `${team?.name ?? '—'} · awaiting departure`
                : `${team?.name ?? '—'} · ${routeText(r, branchShort)}`

          const body = (
            <>
              <div className="flex items-center justify-between gap-2">
                <p className="text-[13px] font-bold text-ink">{r.id}</p>
                <Badge tone={stale ? 'amber' : statusTone(r.status)}>
                  {stale ? 'GPS Stale' : r.status}
                </Badge>
              </div>

              <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px]">
                <p className="truncate text-ink-60">{sub}</p>
                {onMap && (
                  <p className="shrink-0 text-ink-60">
                    {lastPing ? `GPS ${agoText(lastPing)}` : 'Awaiting GPS'}
                  </p>
                )}
              </div>

              {event && (
                <div className="mt-2 text-[11px] text-ink-60">
                  <p className="font-semibold text-ink">{event.label}</p>
                  <p>
                    {event.by && event.by !== '—'
                      ? event.by
                      : 'Actor not recorded'}{' '}
                    · {fmtDateTime(event.at)}
                  </p>
                  {event.gps && (
                    <p className="tabular-nums">GPS {event.gps}</p>
                  )}
                </div>
              )}
            </>
          )

          const cls = cn(
            'block min-h-11 w-full rounded-[16px] px-3 py-2.5 text-left transition hover:bg-ink-4',
            stale && 'bg-danger-12 hover:bg-danger-12',
            selected === r.id && 'bg-periwinkle-18',
          )

          return (
            <li key={r.id} className="border-ink-9 px-1 py-0.5">
              {onMap ? (
                <button
                  type="button"
                  className={cls}
                  aria-pressed={selected === r.id}
                  onClick={() => onSelect(r.id)}
                >
                  {body}
                </button>
              ) : (
                <Link
                  to={
                    r.status === 'Completed'
                      ? `/reports/${r.id}`
                      : `/approvals/${r.id}`
                  }
                  className={cls}
                >
                  {body}
                </Link>
              )}
            </li>
          )
        })}
      </ul>

      {/* Pagination controls */}
      <div className="mt-3 flex shrink-0 items-center justify-between border-t border-ink-9 px-1 pt-3">
        <p className="text-[11px] text-ink-60">
          Showing{' '}
          <span className="font-semibold text-ink">
            {currentPage * PAGE_SIZE + 1}–
            {Math.min((currentPage + 1) * PAGE_SIZE, items.length)}
          </span>{' '}
          of {items.length}
        </p>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={currentPage === 0}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            className="rounded-full border border-ink-9 px-3 py-1.5 text-[11px] font-semibold text-ink transition hover:bg-ink-4 disabled:cursor-not-allowed disabled:opacity-35"
          >
            Previous
          </button>

          <span className="min-w-[42px] text-center text-[11px] font-bold text-plum tabular-nums">
            {currentPage + 1} / {pageCount}
          </span>

          <button
            type="button"
            disabled={currentPage >= pageCount - 1}
            onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
            className="rounded-full border border-ink-9 px-3 py-1.5 text-[11px] font-semibold text-ink transition hover:bg-ink-4 disabled:cursor-not-allowed disabled:opacity-35"
          >
            Next
          </button>
        </div>
      </div>
    </>
  )
}


const agoText = (iso: string) => {
  const a = fmtAge(iso)
  return a === 'just now' ? a : `${a} ago`
}
