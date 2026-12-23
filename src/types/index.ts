/**
 * Shared domain types. These mirror the JSON the Laravel API should return
 * (see README.md → "API contract"), so swapping the mock API for real
 * endpoints needs no UI changes.
 */

/** Portal roles: Super Admin, Maker, Checker. Driver/Custodian use the mobile app only. */
export type Role = 'Super Admin' | 'Maker' | 'Checker' | 'Driver' | 'Custodian'
export type UserStatus = 'Active' | 'Locked'

export interface User {
  id: string
  name: string
  username: string
  role: Role
  mobile: string
  email: string
  status: UserStatus
  /** Branch name or team id (for delivery staff). */
  branchId: string | null
  teamId: string | null
  createdAt?: string
  /** Portal sign-in password (Super Admin / Maker / Checker). UI demo only — the real backend stores it hashed. */
  password?: string
  /** True right after a password reset — pushes the user to Change Password until they pick a new one. */
  mustChangePassword?: boolean
}

export interface Branch {
  id: string
  code: string
  name: string
  address: string
  type: 'Branch' | 'HQ'
  lat: number
  lng: number
  radius: number
  contactName: string
  contactMobile: string
  contactEmail: string
  active: boolean
}

export type TeamStatus = 'Available' | 'On trip'

export interface Team {
  id: string
  name: string
  status: TeamStatus
  /** Request currently being delivered when status is "On trip". */
  currentRequestId: string | null
  memberIds: string[]
  branchId?: string | null
  driverCount?: number
  custodianCount?: number
  minimum?: { drivers: number; custodians: number }
  leaderId?: string | null
  /** Confirmed = checked to have at least 1 driver + 2 custodians; only confirmed teams can be assigned. Any member change makes it a draft again. */
  confirmed: boolean
}

export type Direction = 'Deposit' | 'Withdrawal'
export type Currency = 'MMK' | 'SGD' | 'USD'
export type RequestStatus =
  | 'Pending'
  | 'Approved'
  | 'Rejected'
  | 'Assigned'
  | 'In Transit'
  | 'Completed'
  | 'Cancelled'

export interface TimelineEntry {
  label: string
  by: string
  at: string // ISO timestamp
  gps?: string | null
}

export interface CashRequest {
  id: string
  type: Direction
  branchId: string
  amount: number
  currency: Currency
  date: string // YYYY-MM-DD
  /** How soon the team must finish, e.g. "Within 3 hours" (see COMPLETION_WINDOWS). */
  slot: string
  remarks: string
  createdBy: string // user id
  createdAt: string // ISO
  status: RequestStatus
  teamId: string | null
  /** True while a Checker can still swap the delivery team (Assigned, driver hasn't accepted). */
  canReassign?: boolean
  isReassigned?: boolean
  gpsStale?: boolean
  rejectReason: string | null
  /** Set when the request is cancelled (Maker withdrawal or Checker cancel). */
  cancelReason?: string | null
  /** Who cancelled it: the Maker (own Pending request) or a Checker (Approved/Assigned). */
  cancelledBy?: 'Maker' | 'Checker' | null
  timeline: TimelineEntry[]
}

export type AuditEvent =
  | 'Create'
  | 'Approve'
  | 'Reject'
  | 'Assign'
  | 'Edit'
  | 'Cancel'
  | 'In Transit'
  | 'Completed'
  | 'Team accepted'
  | 'Reassign'
  | 'Pickup OTP verified'
  | 'Drop-off OTP verified'
  | 'Proof of delivery submitted'
  | 'Pickup arrival'
  | 'Drop-off arrival'
  | 'App trip'
  | 'Login'
  | 'Logout'
  | 'Team update'
  | 'Team leader change'

export interface AuditLog {
  id: string
  at: string // ISO with ms
  event: AuditEvent
  requestId: string
  userId: string
  actor?: string | null
  source: 'Web portal' | 'Mobile app'
  gps: string | null
}

export interface DeliveryProof {
  confirmed_amount: string
  receiver_name: string | null
  submitted_at: string
  submitted_by?: string | null
  photo_ids: number[]
  has_signature: boolean
}

export interface Trip {
  teamRoster?: {
    team_id: number
    team_name: string
    members: { employee_id: string; name: string; role: string | null; is_leader: boolean }[]
  } | null
  timeline?: { kind?: string; label: string; at: string; actor?: string | null; gps?: string | null }[]
  status?: string
  startedAt?: string | null
  requestedDate?: string | null
  dueAt?: string | null
  arrivedPickupAt?: string | null
  arrivedDropoffAt?: string | null
  pickupVerifiedAt?: string | null
  dropoffVerifiedAt?: string | null
  completedAt?: string | null
  pickup?: { name: string; address?: string | null } | null
  dropoff?: { name: string; address?: string | null } | null
  proof_of_delivery?: DeliveryProof | null
  id: string // request id
  date: string // YYYY-MM-DD
  branchId: string
  type: Direction
  teamId: string
  amount: number
  currency: Currency
  durationMin: number
  onTime: boolean
}

export interface Notification {
  id: string
  title: string
  body: string
  at: string
  read: boolean
  link: string | null
}

export interface LiveVehicle {
  requestId: string
  teamId: string
  label: string
  /** Position on the 0–100 map grid. */
  x: number
  y: number
  stale: boolean
  lastPingMin: number
}
