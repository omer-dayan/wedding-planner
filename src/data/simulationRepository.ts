import { normalizeSimulation, parseStoredSimulation, type Simulation, type SimulationDraft } from '../domain/simulations.ts'
import { createRecordRepository, localStore, type RecordRepository, type RecordSpec } from './records.ts'
import type { KeyValueStorage } from './storage.ts'

export type SimulationRepository = RecordRepository<Simulation, SimulationDraft, string>

export const simulationSpec: RecordSpec<Simulation, SimulationDraft, string> = {
  normalize: normalizeSimulation,
  author: (email) => ({ addedByEmail: email.trim().toLowerCase() }),
}

export function createLocalSimulationRepository(storage: KeyValueStorage, key = 'wedding-planner.simulations.v1'): SimulationRepository {
  return createRecordRepository(localStore(storage, key, parseStoredSimulation), simulationSpec)
}
