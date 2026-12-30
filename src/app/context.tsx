import type { ReactNode } from 'react'
import { AppContext } from './appContext.ts'
import type { ActivityCommentRepository } from '../data/activityCommentRepository.ts'
import type { ActivityRepository } from '../data/activityLog.ts'
import type { GuestRepository } from '../data/guestRepository.ts'
import type { SongRepository } from '../data/songRepository.ts'
import type { VenueRepository } from '../data/venueRepository.ts'
import type { ExpenseRepository } from '../data/expenseRepository.ts'
import type { SimulationRepository } from '../data/simulationRepository.ts'
import type { PlanRepository } from '../data/planRepository.ts'
import type { SupplierRepository } from '../data/supplierRepository.ts'
import type { TaskRepository } from '../data/taskRepository.ts'
import type { ContractRepository } from '../data/contractRepository.ts'
import type { IdeaRepository } from '../data/ideaRepository.ts'
import type { WidgetFeeds } from '../data/widgetFeed.ts'
import type { Wedding } from '../domain/members.ts'
import type { WeddingRoleId } from '../domain/roles.ts'
import type { settingSetters, WeddingSettings } from '../domain/settings.ts'

export interface SessionUser {
  email: string
  displayName: string
  photoUrl: string
}

export interface AppServices extends WeddingSettings, ReturnType<typeof settingSetters> {
  mode: 'local' | 'cloud'
  guests: GuestRepository
  songs: SongRepository
  venues: VenueRepository
  expenses: ExpenseRepository
  simulations: SimulationRepository
  plans: PlanRepository
  suppliers: SupplierRepository
  tasks: TaskRepository
  contracts: ContractRepository
  ideas: IdeaRepository
  activity: ActivityRepository
  activityComments: ActivityCommentRepository
  /** Where encrypted widget summaries go. Null without the cloud. */
  widgetFeeds: WidgetFeeds | null
  user: SessionUser | null
  wedding: Wedding | null
  weddings: readonly Wedding[]
  onSignOut: (() => Promise<void>) | null
  onSelectWedding: ((id: string) => void) | null
  onRenameWedding: ((name: string) => Promise<void>) | null
  onAddMember: ((email: string, role: WeddingRoleId) => Promise<void>) | null
  onSetMemberRole: ((email: string, role: WeddingRoleId) => Promise<void>) | null
  onRemoveMember: ((email: string) => Promise<void>) | null
}

export function AppServicesProvider({ value, children }: { value: AppServices; children: ReactNode }) {
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}
