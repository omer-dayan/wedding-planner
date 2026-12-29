import type { WeddingRoleId } from './roles.ts'

export const SIDES = ['groom', 'bride', 'shared'] as const
export type Side = (typeof SIDES)[number]

export const SUB_SIDES = ['none', 'parents', 'brother', 'sister'] as const
export type SubSide = (typeof SUB_SIDES)[number]

export const CATEGORIES = ['family', 'friends', 'work', 'other'] as const
export type Category = (typeof CATEGORIES)[number]

/** How likely each person in a party is to come. Everyone starts at 'maybe'. */
export const LIKELIHOODS = [
  { id: 'yes', label: 'בטוח בא' },
  { id: 'maybe', label: 'אולי בא' },
  { id: 'no', label: 'כנראה שלא בא' },
] as const
export type Likelihood = (typeof LIKELIHOODS)[number]['id']

export function isLikelihood(value: unknown): value is Likelihood {
  return value === 'yes' || value === 'maybe' || value === 'no'
}

/** One entry per person in the party: keeps what is known, pads with 'maybe', and drops the extra. */
export function fitLikelihoods(value: unknown, partySize: number): Likelihood[] {
  const known = Array.isArray(value) ? value.map((entry) => (isLikelihood(entry) ? entry : 'maybe')) : []
  const size = Number.isInteger(partySize) && partySize > 0 ? Math.min(partySize, 100) : 0
  return Array.from({ length: size }, (_, index) => known[index] ?? 'maybe')
}

/**
 * Who in the party drinks alcohol, one entry per person. Guests saved with only a count
 * get that many drinkers first, and the list always matches the party size.
 */
export function fitDrinks(value: unknown, count: number, partySize: number): boolean[] {
  const size = Number.isInteger(partySize) && partySize > 0 ? Math.min(partySize, 100) : 0
  const known = Array.isArray(value) ? value.map((entry) => entry === true) : null
  return Array.from({ length: size }, (_, index) => (known ? known[index] ?? false : index < count))
}

export const RSVP_STATUSES = ['pending', 'attending', 'declined', 'maybe'] as const
export type RsvpStatus = (typeof RSVP_STATUSES)[number]

export interface GuestDraft {
  fullName: string
  phone: string
  side: Side | null
  subSide: SubSide
  category: Category
  /** Id in the wedding's guest category tree. Empty when the guest is not in a category yet. */
  categoryId: string
  role: WeddingRoleId | null
  group: string
  partySize: number
  /** Children aged 0 to 3 arriving with this guest, in addition to partySize. */
  childrenSmall: number
  /** Children aged 4 to 10 arriving with this guest, in addition to partySize. */
  childrenOlder: number
  /** How many of the party drink alcohol: the number of true entries in drinks. */
  drinkerCount: number
  /** Whether each person in the party drinks alcohol, one entry per person. */
  drinks: boolean[]
  /** How likely each person in the party is to come, one entry per person. */
  attendance: Likelihood[]
  partySizeAssumed: boolean
  rsvp: RsvpStatus
  notes: string
}

export interface Guest extends GuestDraft {
  id: string
  createdAt: string
  updatedAt: string
}

export type { WeddingRoleId } from './roles.ts'

export function isSide(value: unknown): value is Side {
  return typeof value === 'string' && (SIDES as readonly string[]).includes(value)
}

export function isSubSide(value: unknown): value is SubSide {
  return typeof value === 'string' && (SUB_SIDES as readonly string[]).includes(value)
}

export function isCategory(value: unknown): value is Category {
  return typeof value === 'string' && (CATEGORIES as readonly string[]).includes(value)
}

export function isRsvp(value: unknown): value is RsvpStatus {
  return typeof value === 'string' && (RSVP_STATUSES as readonly string[]).includes(value)
}
