import { useState, type DragEvent } from 'react'
import { Avatar, Badge, Button, Card, ErrorBlock, Input, LoadingBlock, Modal, PageHeader, Select, StatusBadge } from '@/components/ui'
import { cn } from '@/lib/cn'
import { api, ApiError } from '@/services/api'
import { portalApi } from '@/services/httpApi'
import { LIVE_STATUS_OPTIONS, useApi, useInvalidate } from '@/store/data'
import { useToast } from '@/store/toast'
import { useAuth } from '@/store/auth'
import type { Team, User } from '@/types'
import UsersTabs from './UsersTabs'

/** AP-03 · Delivery Teams — group drivers/custodians into operational units. */
export default function Teams() {
  //added readonly for Maker 
  const { user } = useAuth()
  const isReadOnly = user?.role === 'Maker' || user?.role === 'Checker'

  const { data: teams, error, reload } = useApi(() => portalApi.teams(), [], LIVE_STATUS_OPTIONS)
  const { data: users, error: usersError, reload: reloadUsers } = useApi(() => portalApi.users({ role: 'delivery' }), [], LIVE_STATUS_OPTIONS)
  const { data: unassigned, error: unassignedError, reload: reloadUnassigned } = useApi(
    () => portalApi.users({ role: 'delivery', unassigned: '1' }), [], LIVE_STATUS_OPTIONS,
  )
  const { data: branches } = useApi(() => api.branches.list())
  const invalidate = useInvalidate()
  const toast = useToast()
  const [editing, setEditing] = useState<Team | 'new' | null>(null)
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  const [addFor, setAddFor] = useState<User | null>(null)
  const { data: targetTeams, loading: targetTeamsLoading, error: targetTeamsError, reload: reloadTargetTeams } = useApi(
    () => addFor ? portalApi.teams(addFor.id) : Promise.resolve([]), [addFor?.id], LIVE_STATUS_OPTIONS,
  )

  const loadError = error ?? usersError ?? unassignedError
  if (loadError) return <ErrorBlock error={loadError} onRetry={() => { reload(); reloadUsers(); reloadUnassigned() }} />
  if (!teams || !users || !branches || !unassigned) return <LoadingBlock />

  // Branch Makers / Checkers only see teams + delivery members from their own branch.
  const byId = (id: string) => users.find((u) => u.id === id)
  const branchName = (id: string | null | undefined) => (id ? (branches.find((b) => b.id === id)?.name ?? id) : 'No branch')
  const teamBranch = (t: Team) => t.branchId

  const moveTo = async (userId: string, team: Team) => {
    if (team.memberIds.includes(userId)) return
    try {
      await api.teams.update(team.id, { name: team.name, memberIds: [...team.memberIds, userId] })
      invalidate()
      toast(`${byId(userId)?.name} added to ${team.name}. Update added to their inbox.`)
    } catch (e) {
      toast((e as ApiError).message, 'error')
    }
  }

  const removeFrom = async (userId: string, team: Team) => {
    try {
      await api.teams.update(team.id, { name: team.name, memberIds: team.memberIds.filter((m) => m !== userId) })
      invalidate()
      toast(`${byId(userId)?.name} moved to unassigned. Update added to their inbox.`, 'info')
    } catch (e) {
      toast((e as ApiError).message, 'error')
    }
  }

  /** Lock the team in once it has at least 1 driver + 2 custodians. */
  const confirmTeam = async (team: Team) => {
    try {
      await api.teams.update(team.id, { name: team.name, memberIds: team.memberIds, confirmed: true })
      invalidate()
      toast(`${team.name} confirmed. It can now be assigned to deliveries.`)
    } catch (e) {
      toast((e as ApiError).message, 'error')
    }
  }

  const dropProps = (key: string, onDrop: (userId: string) => void) => ({
    onDragOver: (e: DragEvent) => {
      e.preventDefault()
      setDropTarget(key)
    },
    onDragLeave: () => setDropTarget((t) => (t === key ? null : t)),
    onDrop: (e: DragEvent) => {
      e.preventDefault()
      setDropTarget(null)
      const id = e.dataTransfer.getData('text/user-id')
      if (id) onDrop(id)
    },
  })

  return (
    <>
      <UsersTabs />
      <PageHeader
        title="Delivery Team Grouping"
        subtitle="Bundle delivery members from the same branch into named operational units"
        // actions={<Button onClick={() => setEditing('new')}>+ Create Team</Button>}
        actions={
          !isReadOnly ? (
            <Button onClick={() => setEditing('new')}>+ Create Team</Button>
          ) : undefined
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {teams.map((t) => {
          // A team out on a delivery is locked: no drag in/out, no remove, no edit.
          const locked = t.status === 'On trip'
          return (
            <Card key={t.id} padded={false} className={cn('flex flex-col p-4 transition', dropTarget === t.id && 'ring-4 ring-violet/30')}>
              <div {...(locked || isReadOnly ? {} : dropProps(t.id, (id) => moveTo(id, t)))} className="flex flex-1 flex-col">
                <p className="text-[16px] font-bold text-ink">{t.name}</p>
                <p className="mt-0.5 truncate text-[12px] font-semibold text-violet">
                  {t.memberIds.length ? branchName(teamBranch(t)) : 'No branch yet'}
                </p>
                <div className="mt-1 mb-3 flex items-center justify-between">
                  <span className="text-[11px] text-ink-60">
                    {t.driverCount}/{t.minimum?.drivers} driver · {t.custodianCount}/{t.minimum?.custodians} custodians
                  </span>
                  {t.confirmed ? (
                    <StatusBadge status={t.status} tone={t.status === 'On trip' ? 'violet' : 'lime'} />
                  ) : (
                    <StatusBadge status="Draft" tone="amber" />
                  )}
                </div>
                <ul className="flex flex-1 flex-col gap-2">
                  {t.memberIds.length === 0 && (
                    <li className="rounded-[16px] border border-dashed border-ink-9 px-3 py-4 text-center text-[12px] text-ink-38">
                      Drop members here
                    </li>
                  )}
                  {t.memberIds.map((id) => {
                    const u = byId(id)
                    return u ? (
                      <MemberRow
                        key={id}
                        user={u}
                        branch={branchName(u.branchId)}
                        isLeader={t.leaderId === id}
                        onRemove={locked || isReadOnly ? undefined : () => removeFrom(id, t)}
                      />
                    ) : null
                  })}
                </ul>
                {locked ? (
                  <p className="mt-3 rounded-[16px] bg-periwinkle-18 px-3 py-2.5 text-center text-[11px] font-semibold text-plum">
                    On a delivery · Member changes unlock when the trip ends
                  </p>
                ) : !isReadOnly ? (
                  <>
                    {!t.confirmed && (
                      <Button size="sm" className="mt-3 w-full !py-2.5" onClick={() => confirmTeam(t)}>
                        Confirm team
                      </Button>
                    )}
                    <Button variant="ghost" size="sm" className="mt-2 w-full !py-2.5" onClick={() => setEditing(t)}>
                      Edit members
                    </Button>
                  </>
                ) : null}
              </div>
            </Card>
          )
        })}

        <Card padded={false} className={cn('p-4 transition', dropTarget === 'none' && 'ring-4 ring-violet/30')}>
          <div
            // {...dropProps('none', (id) => {
            //   const t = teams.find((x) => x.memberIds.includes(id))
            //   if (t) removeFrom(id, t)
            // })}
            {...(!isReadOnly
              ? dropProps('none', (id) => {
                const t = teams.find((x) => x.memberIds.includes(id))
                if (t) removeFrom(id, t)
              })
              : {})}

          >
            <p className="text-[16px] font-bold text-ink">Unassigned members · {unassigned.length}</p>
            <p className="mt-1 mb-3 text-[11px] text-ink-60">Drag or add into a team</p>
            {/* Shows 5 people (5 × 46px rows + gaps); the rest scroll. */}
            <ul className="-mr-2 flex max-h-[246px] flex-col gap-1 overflow-y-auto pr-2">
              {unassigned.length === 0 && <li className="py-4 text-center text-[12px] text-ink-38">Everyone is in a team.</li>}
              {unassigned.map((u) => (
                <li
                  key={u.id}
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData('text/user-id', u.id)}
                  className="flex cursor-grab items-center justify-between gap-2 rounded-[16px] px-2 py-2 hover:bg-ink-4"
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <Avatar name={u.name} size={30} />
                    <span className="min-w-0 leading-tight">
                      <span className="block truncate text-[12px] font-bold text-ink">{u.name}</span>
                      <span className="block truncate text-[10px] text-ink-60">
                        {u.role} · {branchName(u.branchId)}
                      </span>
                    </span>
                  </span>
                  {/* <button type="button" onClick={() => setAddFor(u)} className="shrink-0 text-[11px] font-bold text-violet hover:underline">
                    + Add
                  </button> */}
                  {!isReadOnly && (
                    <button
                      type="button"
                      onClick={() => setAddFor(u)}
                      className="shrink-0 text-[11px] font-bold text-violet hover:underline"
                    >
                      + Add
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </Card>
      </div>

      {editing && !isReadOnly && (
        <TeamForm
          team={editing === 'new' ? null : editing}

          onClose={() => setEditing(null)}
        />
      )}

      <Modal
        open={!isReadOnly && !!addFor}
        onClose={() => setAddFor(null)}
        size="sm"
        title={`Add ${addFor?.name ?? ''} to…`}
        subtitle={addFor ? `Only teams from ${branchName(addFor.branchId)} (or empty teams) are listed` : undefined}
      >
        <ul className="flex flex-col gap-2 pb-2">
          {targetTeamsError && <ErrorBlock error={targetTeamsError} onRetry={reloadTargetTeams} />}
          {addFor && !targetTeamsLoading && !targetTeamsError && targetTeams?.length === 0 && (
            <li className="py-4 text-center text-[12px] text-ink-38">No team from this branch yet. Create one first.</li>
          )}
          {!targetTeamsLoading && !targetTeamsError && targetTeams?.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                disabled={t.status === 'On trip'}
                onClick={async () => {
                  if (addFor) await moveTo(addFor.id, t)
                  setAddFor(null)
                }}
                className="flex w-full items-center justify-between rounded-[18px] bg-white/70 px-4 py-3 text-left hover:bg-white disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-white/70"
              >
                <span>
                  <span className="block text-[14px] font-bold text-ink">{t.name}</span>
                  <span className="block text-[11px] text-ink-60">
                    {t.memberIds.length} members{t.confirmed ? '' : ' · draft'}
                  </span>
                </span>
                <StatusBadge status={t.status} />
              </button>
            </li>
          ))}
        </ul>
      </Modal>
    </>
  )
}

/** `onRemove` omitted = locked (team on a trip): not draggable, no remove button. */
function MemberRow({ user, branch, onRemove, isLeader }: {
  user: User
  branch: string
  onRemove?: () => void
  isLeader: boolean
}) {
  return (
    <li
      draggable={!!onRemove}
      onDragStart={(e) => e.dataTransfer.setData('text/user-id', user.id)}
      className={cn('group flex items-center justify-between gap-2 rounded-[16px] bg-ink-6 px-2.5 py-2', onRemove && 'cursor-grab')}
    >
      <span className="flex min-w-0 items-center gap-2.5">
        <Avatar name={user.name} size={30} />
        <span className="min-w-0 leading-tight">
          <span className="block truncate text-[12px] font-bold text-ink">{user.name}</span>
          <span className="block truncate text-[10px] text-ink-60">
            {user.role} · {branch}
          </span>
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-1">
        {isLeader && <span className="rounded-full bg-periwinkle-18 px-2.5 py-1 text-[11px] font-bold text-plum">Team lead</span>}
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${user.name}`}
          className="text-[11px] font-bold text-ink-38 opacity-100 hover:text-danger sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"
        >
          ✕
        </button>
      )}
      </span>
    </li>
  )
}

function TeamForm({ team, onClose }: { team: Team | null; onClose: () => void }) {
  const invalidate = useInvalidate()
  const toast = useToast()
  const [nameInput, setName] = useState<string>()
  const [members, setMembers] = useState<string[]>(team?.memberIds ?? [])
  const [leaderId, setLeaderId] = useState(team?.leaderId ?? '')
  const [branchInput, setBranchId] = useState<string>()
  const selected = members.join(',')
  const { data: options, loading: optionsLoading, error: optionsError, reload: reloadOptions } = useApi(
    () => portalApi.teamForm({ team: team?.id ?? '', branch: branchInput ?? '', selected }),
    [team?.id, branchInput, selected],
  )
  const branchId = branchInput ?? team?.branchId ?? options?.lockedBranch ?? ''
  const name = nameInput ?? team?.name ?? options?.suggestedName ?? ''
  const [error, setError] = useState<string>()
  const [ruleError, setRuleError] = useState<string>()
  const [busy, setBusy] = useState(false)

  const pickable = options?.members ?? []
  const branchOptions = options?.branches ?? []
  const pickBranch = (id: string) => {
    setBranchId(id)
    setMembers([])
    setLeaderId('')
    setRuleError(undefined)
  }
  const mix = options?.mix
  const minimum = options?.minimum
  const toggle = (id: string) => {
    if (id === leaderId && members.includes(id)) setLeaderId('')
    setRuleError(undefined)
    setMembers((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]))
  }

  const save = async (confirmed: boolean) => {
    if (!branchId) {
      setRuleError('Select a branch.')
      return
    }
    setBusy(true)
    try {
      if (team) await api.teams.update(team.id, { name, memberIds: members, confirmed, leaderId })
      else await api.teams.create({ name, memberIds: members, confirmed, leaderId })
      invalidate()
      toast(confirmed ? `${name} confirmed.` : `${name} saved as a draft. Confirm it once it has 1 driver and 2 custodians.`)
      onClose()
    } catch (e) {
      const ae = e as ApiError
      if (ae.fields?.members || ae.fields?.leaderId) setRuleError(ae.message)
      else setError(ae.fields?.name ?? ae.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={team ? `Edit ${team.name}` : 'Create Team'}
      subtitle="Select a branch and its members, then choose one custodian as team lead."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="ghost" onClick={() => save(false)} disabled={busy || optionsLoading || !options}>
            Save draft
          </Button>
          <Button onClick={() => save(true)} loading={busy} disabled={optionsLoading || !options}>
            Save &amp; confirm
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <Input label="Team name" value={name} onChange={(e) => setName(e.target.value)} error={error} />
        <Select
          label="Branch"
          placeholder="Select branch"
          value={branchId}
          onChange={(e) => pickBranch(e.target.value)}
          options={branchOptions}
          hint="All members must be from this branch. Changing it clears the picked members."
          required
        />
        <div className="flex flex-wrap items-center gap-2 text-[12px] font-semibold">
          {mix && minimum && <>
            <Badge tone={mix.drivers >= minimum.drivers ? 'lime' : 'neutral'}>
              Driver {mix.drivers}/{minimum.drivers}
            </Badge>
            <Badge tone={mix.custodians >= minimum.custodians ? 'lime' : 'neutral'}>
              Custodians {mix.custodians}/{minimum.custodians}
            </Badge>
          </>}
          {ruleError && <span className="text-danger">{ruleError}</span>}
        </div>
        {optionsError && <ErrorBlock error={optionsError} onRetry={reloadOptions} />}
        {branchId && !optionsLoading && !optionsError && pickable.length === 0 && (
          <p className="text-[12px] text-ink-60">No unassigned drivers or custodians at this branch. Add them in User Accounts first.</p>
        )}
        <ul className="-mr-2 grid max-h-[340px] gap-2 overflow-y-auto pr-2 sm:grid-cols-2">
          {pickable.map((u) => {
            const on = members.includes(u.id)
            return (
              <li key={u.id}>
                <label
                  className={cn(
                    'flex cursor-pointer items-center gap-2.5 rounded-[16px] border px-3 py-2.5 transition',
                    on ? 'border-violet/40 bg-periwinkle-18' : 'border-white/95 bg-white/70 hover:bg-white',
                  )}
                >
                  <input type="checkbox" checked={on} onChange={() => toggle(u.id)} className="size-4 accent-[#721cb8]" />
                  <Avatar name={u.name} size={28} />
                  <span className="min-w-0 flex-1 leading-tight">
                    <span className="block truncate text-[12px] font-bold text-ink">{u.name}</span>
                    <span className="block text-[10px] text-ink-60">{u.role}</span>
                  </span>
                </label>
                {on && u.canLead && (
                  <button type="button" role="switch" aria-checked={leaderId === u.id}
                    aria-label={`Team lead for ${u.name}`}
                    disabled={busy}
                    onClick={() => { setLeaderId(leaderId === u.id ? '' : u.id); setRuleError(undefined) }}
                    className="mt-1 flex min-h-10 w-full items-center justify-between rounded-xl px-3 text-[12px] font-semibold text-plum hover:bg-ink-6 focus-visible:outline-2 focus-visible:outline-violet">
                    Team lead
                    <span aria-hidden="true" className={cn('flex h-5 w-9 items-center rounded-full border px-0.5 transition', leaderId === u.id ? 'justify-end border-violet bg-violet' : 'border-ink-38')}>
                      <span className={cn('size-3.5 rounded-full', leaderId === u.id ? 'bg-white' : 'bg-ink-60')} />
                    </span>
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      </div>
    </Modal>
  )
}
