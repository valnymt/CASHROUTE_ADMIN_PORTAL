import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { IconMapPin, IconMenu } from '@/components/icons'
import { Badge, Modal } from '@/components/ui'
import { fmtDateTime } from '@/lib/format'
import { api } from '@/services/api'
import { useApi } from '@/store/data'

const STALE_THRESHOLD = 120_000

export default function Topbar({
  crumbs,
  title,
  onMenu,
}: {
  crumbs: string[]
  title: string
  onMenu: () => void
}) {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [now, setNow] = useState(Date.now())

  // Reuse the live trips API from LiveMonitoring.
  const {
    data: liveTrips,
    error,
    reload,
  } = useApi(() => api.trips.live(), [], { pollMs: 3_000 })

  // Update stale status periodically, even if GPS data hasn't changed.
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(Date.now())
    }, 10_000)

    return () => window.clearInterval(timer)
  }, [])

  // Only count In Transit trips with missing or old GPS updates.
  const staleTrips = (liveTrips ?? []).filter(trip => {
    if (trip.status.toLowerCase() !== 'in transit') return false

    if (!trip.lastPingAt) return true

    return now - Date.parse(trip.lastPingAt) >= STALE_THRESHOLD
  })

  return (
    <header className="flex min-h-[56px] items-center gap-3">
      <button
        type="button"
        aria-label="Open menu"
        onClick={onMenu}
        className="glass grid size-11 shrink-0 place-items-center rounded-[22px] text-ink lg:hidden"
      >
        <IconMenu />
      </button>

      <div className="min-w-0 flex-1 leading-normal">
        <p className="hidden truncate text-[12px] text-ink-60 sm:block">
          {['CashRoute', ...crumbs].join('  ›  ')}
        </p>

        <h1 className="truncate text-[22px] font-bold text-plum sm:text-[26px]">
          {title}
        </h1>
      </div>

      {/* Stale GPS notification bell */}
      <button
        type="button"
        aria-label={`${staleTrips.length} stale GPS alerts`}
        aria-haspopup="dialog"
        onClick={() => {
          setOpen(true)
          reload()
        }}
        className={`glass relative grid size-11 shrink-0 place-items-center rounded-[22px] transition ${staleTrips.length > 0 ? 'text-amber-500' : 'text-ink'
          }`}
      >
        <IconMapPin className="size-5" />

        {staleTrips.length > 0 && (
          <span className="absolute -top-1 -right-1 grid h-[19px] min-w-[19px] place-items-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-white">
            {staleTrips.length > 99 ? '99+' : staleTrips.length}
          </span>
        )}
      </button>

      {/* Stale GPS notification modal */}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Stale GPS alerts"
        size="sm"
      >
        {error ? (
          <div className="grid gap-3">
            <p className="text-[12px] text-ink-60">
              Unable to load live GPS information.
            </p>

            <button
              type="button"
              onClick={reload}
              className="text-left text-[12px] font-bold text-violet"
            >
              Retry loading
            </button>
          </div>
        ) : !liveTrips ? (
          <p className="text-[12px] text-ink-60">
            Loading GPS information…
          </p>
        ) : staleTrips.length === 0 ? (
          <div className="py-6 text-center">
            <p className="text-[14px] font-bold text-ink">
              All GPS updates are healthy
            </p>
            <p className="mt-1 text-[12px] text-ink-60">
              No stale GPS updates detected.
            </p>
          </div>
        ) : (
          <div className="grid gap-2">
            <p className="mb-1 text-[11px] text-ink-60">
              {staleTrips.length} team
              {staleTrips.length !== 1 ? 's have' : ' has'} not updated
              their location for at least 2 minutes.
            </p>

            {staleTrips.map(trip => (
              <div
                key={trip.id}
                className="rounded-[16px] bg-danger-12 p-3 transition hover:bg-danger-12"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[13px] font-bold text-ink">
                    {trip.id}
                  </p>

                  <Badge tone="amber">GPS Stale</Badge>
                </div>

                <p className="mt-0.5 text-[11px] text-ink-60">
                  Last GPS update:{' '}
                  {trip.lastPingAt
                    ? fmtDateTime(trip.lastPingAt)
                    : 'No GPS update recorded'}
                </p>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false)
                      navigate('/live')
                    }}
                    className="rounded-full bg-violet px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-violet-2"
                  >
                    Live Monitoring
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false)
                      navigate(`/approvals/${trip.id}`)
                    }}
                    className="rounded-full bg-violet px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-violet-2"
                  >
                    View Request Details
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </header>
  )
}
