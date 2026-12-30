import { normalizePlanned, parseStoredPlanned, type Planned, type PlannedDraft } from '../domain/budgetPlan.ts'
import { createRecordRepository, localStore, type RecordRepository, type RecordSpec } from './records.ts'
import type { KeyValueStorage } from './storage.ts'

export type PlanRepository = RecordRepository<Planned, PlannedDraft, string>

export const planSpec: RecordSpec<Planned, PlannedDraft, string> = {
  normalize: normalizePlanned,
  author: (email) => ({ addedByEmail: email.trim().toLowerCase() }),
}

export function createLocalPlanRepository(storage: KeyValueStorage, key = 'wedding-planner.plans.v1'): PlanRepository {
  return createRecordRepository(localStore(storage, key, parseStoredPlanned), planSpec)
}
