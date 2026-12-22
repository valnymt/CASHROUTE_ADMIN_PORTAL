import type { AuditLog, Branch, CashRequest, Currency, RequestStatus, Role, Team, Trip, User } from '@/types'
import { ApiError, type Api, type DirectoryBranch, type LiveTrip } from './types'

/**
 * Real implementation against the separate Laravel backend
 * (../Cashroute_backend). Enable with VITE_USE_MOCK_API=false and set
 * VITE_API_BASE_URL to the backend's /api URL.
 *
 * Assumes Laravel Sanctum SPA auth (session cookie + XSRF-TOKEN cookie) and
 * the routes listed in README.md → "API contract". Validation errors are
 * expected in Laravel's default 422 format: { message, errors: { field: [..] } }.
 */

const BASE = (import.meta.env.VITE_API_BASE_URL ?? '/CASHROUTE/CashRouteBackEnd/public/api').replace(/\/+$/, '')
/** Backend root (without /api), for Sanctum's CSRF cookie endpoint. */
const BACKEND_ROOT = BASE.replace(/\/api$/, '')

function xsrfToken() {
  const m = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]+)/)
  return m ? decodeURIComponent(m[1]!) : ''
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method,
    credentials: 'include',
    cache: method === 'GET' ? 'no-store' : undefined,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      'X-XSRF-TOKEN': xsrfToken(),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (res.status === 204) return undefined as T
  const json = await res.json().catch(() => ({}))
  if (!res.ok) {
    const fields: Record<string, string> = {}
    for (const [k, v] of Object.entries(json.errors ?? {})) fields[k] = Array.isArray(v) ? String(v[0]) : String(v)
    throw new ApiError(json.message ?? res.statusText, json.code ?? (res.status === 422 ? 'validation' : 'error'), res.status, fields)
  }
  // Accept both bare payloads and Laravel API Resources ({ data: ... }).
  return (json && typeof json === 'object' && 'data' in json ? json.data : json) as T
}

// const get = <T>(p: string) => request<T>('GET', p)

// Share identical GET requests while they are still in progress.
const inFlightGets = new Map<string, Promise<unknown>>()

const get = <T>(p: string): Promise<T> => {
  const existing = inFlightGets.get(p)

  if (existing) {
    return existing as Promise<T>
  }

  const promise = request<T>('GET', p).finally(() => {
    inFlightGets.delete(p)
  })

  inFlightGets.set(p, promise)

  return promise
}
const post = <T>(p: string, b?: unknown) => request<T>('POST', p, b)
const put = <T>(p: string, b?: unknown) => request<T>('PUT', p, b)

export type PortalHistoryRow = Pick<CashRequest, 'id' | 'date' | 'branchId' | 'teamId' | 'type' | 'amount' | 'currency'> & {
  status: RequestStatus
  hasTrip: boolean
  branchName: string
  teamName: string | null
  durationMin: number | null
  onTime: boolean | null
}

type PortalReport = {
  rows: PortalHistoryRow[]
  currency: Currency
  stats: {
    n: number
    amount: number
    avg: number
    onTime: number
    perDay: { count: number; amount: number; dur: number; on: number; late: number }[]
    perBranch: [string, { count: number; amount: number; deposits: number; withdrawals: number }][]
  }
}

function queryPath(path: string, filters: Record<string, string>) {
  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== ''))
  return query.size ? `${path}?${query}` : path
}

export const portalApi = {
  branches: (filters: Record<string, string>) => get<{ rows: Branch[]; counts: { all: number; active: number; inactive: number } }>(
    queryPath('/branches', { ...filters, metadata: '1' }),
  ),
  branch: (id: string) => get<Branch>(`/branches/${encodeURIComponent(id)}`),
  users: (filters: Record<string, string>) => get<User[]>(queryPath('/users', { ...filters, portal: '1' })),
  teams: (member = '') => get<Team[]>(queryPath('/teams', { portal: '1', member })),
  requestForm: () => get<{
    branches: { value: string; label: string; name: string; disabled: boolean }[]
    hqName: string | null
    lockedBranch: string | null
    defaultBranch: string
    defaultWindow: string
    windows: { value: string; label: string }[]
  }>('/portal/request-form'),
  userForm: () => get<{
    nextId: string
    roles: { value: Role; label: string; delivery: boolean }[]
    branches: { value: string; label: string }[]
  }>('/portal/user-form'),
  teamForm: (filters: Record<string, string>) => get<{
    suggestedName: string
    lockedBranch: string | null
    branches: { value: string; label: string }[]
    members: (User & { canLead: boolean })[]
    mix: { drivers: number; custodians: number }
    minimum: { drivers: number; custodians: number }
  }>(queryPath('/portal/team-form', filters)),
  unregisteredBranches: () => get<DirectoryBranch[]>('/branch-directory?unregistered=1'),
  assignmentTeams: (id: string) => get<(Team & { canTake: boolean; driverCount: number; custodianCount: number })[]>(
    `/portal/requests/${encodeURIComponent(id)}/teams`,
  ),
  monitor: (gps: string) => get<CashRequest[]>(queryPath('/requests', { view: 'monitor', gps })),
  authorizeLocation: (socketId: string, channelName: string) =>
    post<{ auth: string }>('/broadcasting/auth', { socket_id: socketId, channel_name: channelName }),
  live: (gps: string) => get<{ trips: LiveTrip[]; activeCount: number; staleCount: number; lastPingAt: string | null; locationChannel?: string | null }>(
    queryPath('/trips/live', { gps, metadata: '1' }),
  ),
  counts: () => get<{ onRoad: number; toReview: number }>('/portal/counts'),
  requests: (filters: Record<string, string>) => get<CashRequest[]>(queryPath('/requests', { ...filters, view: 'requests' })),
  approvals: (filters: Record<string, string>) => get<{ rows: CashRequest[]; counts: Record<string, number> }>(queryPath('/portal/approvals', filters)),
  audit: (filters: Record<string, string>) => get<AuditLog[]>(queryPath('/audit-logs', filters)),
  history: (filters: Record<string, string>) => get<PortalHistoryRow[]>(queryPath('/portal/history', filters)),
  report: (filters: Record<string, string>) => get<PortalReport>(queryPath('/portal/reports', filters)),
}

export const httpApi: Api = {
  auth: {
    me: () => get<User | null>('/me').catch((e: ApiError) => (e.status === 401 ? null : Promise.reject(e))),
    login: async (username, password) => {
      await fetch(`${BACKEND_ROOT}/sanctum/csrf-cookie`, { credentials: 'include' })
      return post('/login', { username, password })
    },
    logout: () => post('/logout'),
    simulateLockout: async () => {
      throw new ApiError('Lockout simulation is only available in demo mode.', 'unsupported', 400)
    },
    changePassword: (currentPassword, newPassword) =>
      post('/me/password', { current_password: currentPassword, password: newPassword }),
  },
  branches: {
    list: () => get('/branches'),
    directory: () => get('/branch-directory'),
    create: (d) => post('/branches', d),
    update: (id, d) => put(`/branches/${id}`, d),
  },
  users: {
    list: () => get('/users'),
    create: (d) => post('/users', d),
    update: (id, d) => put(`/users/${id}`, d),
    reactivate: (id) => post(`/users/${id}/reactivate`),
  },
  teams: {
    list: () => get('/teams'),
    create: (d) => post('/teams', d),
    update: (id, d) => put(`/teams/${id}`, d),
    setLeader: (id, leaderId) => put(`/teams/${encodeURIComponent(id)}/leader`, { leaderId }),
  },
  requests: {
    list: () => get('/requests'),
    get: (id) => get(`/requests/${id}`),
    create: (d) => post('/requests', d),
    update: (id, d) => put(`/requests/${id}`, d),
    cancel: (id, reason) => post(`/requests/${id}/cancel`, { reason }),
    approve: (id) => post(`/requests/${id}/approve`),
    reject: (id, reason) => post(`/requests/${id}/reject`, { reason }),
    assign: (id, teamId) => post(`/requests/${id}/assign`, { team_id: teamId }),
  },
  audit: { list: () => get('/audit-logs') },
  trips: {
    list: () => get('/trips'),
    live: () => get<LiveTrip[]>('/trips/live'),
    route: (reference, position, planned) => get<{ geometry: { coordinates: [number, number][] } } | null>(
      queryPath(`/trips/${encodeURIComponent(reference)}/route`, { position, planned: planned ? '1' : '' }),
    ),
    detail: (reference) => get<Trip>(`/trips/${encodeURIComponent(reference)}`)
      .catch((error: ApiError) => error.status === 404 ? null : Promise.reject(error)),
    proofImageUrl: (reference, image) => `${BASE}/trips/${encodeURIComponent(reference)}/proof-of-delivery/${image}`,
  },
  notifications: {
    list: () => get('/notifications'),
    markAllRead: () => post('/notifications/read-all'),
  },
}
