import { ValidationError } from './errors.ts'
import { normalizeBlockedDates, readBlockedDates } from './blockedDates.ts'
import { normalizeFamilyPlaces, readFamilyPlaces } from './geo.ts'
import { normalizeGuestCategories, readGuestCategories } from './guestCategories.ts'
import { normalizeWeddingDate } from './members.ts'
import { readPalette } from './palette.ts'
import { normalizeVenueQuestions, readVenueQuestions } from './venueQuestions.ts'
import { normalizeSongFamilies, readSongFamilies } from './songFamilies.ts'
import { normalizeSupplierTypes, readSupplierTypes } from './suppliers.ts'
import { normalizeWidgetKeys, readWidgetKeys } from './widgetKeys.ts'

/** The budget the couple set for themselves, in agorot; 0 when not set. */
function readBudgetTarget(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100_000_000_000 ? value : 0
}

function normalizeBudgetTarget(value: number): number {
  if (!Number.isInteger(value) || value < 0 || value > 100_000_000_000) throw new ValidationError(['budget-target'])
  return value
}

/** Wedding-wide settings the couple edits. `read` accepts anything stored; `normalize` validates a new value. */
export const SETTINGS = {
  weddingDate: { read: (value: unknown) => (typeof value === 'string' ? value : ''), normalize: normalizeWeddingDate },
  venueQuestions: { read: readVenueQuestions, normalize: normalizeVenueQuestions },
  guestCategories: { read: readGuestCategories, normalize: normalizeGuestCategories },
  familyPlaces: { read: readFamilyPlaces, normalize: normalizeFamilyPlaces },
  blockedDates: { read: readBlockedDates, normalize: normalizeBlockedDates },
  palette: { read: readPalette, normalize: readPalette },
  supplierTypes: { read: readSupplierTypes, normalize: normalizeSupplierTypes },
  budgetTarget: { read: readBudgetTarget, normalize: normalizeBudgetTarget },
  songFamilies: { read: readSongFamilies, normalize: normalizeSongFamilies },
  widgetKeys: { read: readWidgetKeys, normalize: normalizeWidgetKeys },
}

export type SettingKey = keyof typeof SETTINGS
export type WeddingSettings = { [K in SettingKey]: ReturnType<(typeof SETTINGS)[K]['read']> }
export type SettingValue<K extends SettingKey> = Parameters<(typeof SETTINGS)[K]['normalize']>[0]

export const SETTING_KEYS = Object.keys(SETTINGS) as SettingKey[]

export function normalizeSetting<K extends SettingKey>(key: K, value: SettingValue<K>): WeddingSettings[K] {
  return (SETTINGS[key].normalize as (value: SettingValue<K>) => WeddingSettings[K])(value)
}

export function readSettings(source: (key: SettingKey) => unknown): WeddingSettings {
  return Object.fromEntries(SETTING_KEYS.map((key) => [key, SETTINGS[key].read(source(key) as never)])) as WeddingSettings
}

export type SaveSetting = <K extends SettingKey>(key: K, value: SettingValue<K>) => Promise<void>

/** The page-facing setters, all routed through one save function (null when the viewer cannot edit). */
export function settingSetters(save: SaveSetting | null) {
  const setter = <K extends SettingKey>(key: K) => (save ? (value: SettingValue<K>) => save(key, value) : null)
  return {
    onSetWeddingDate: setter('weddingDate'),
    onSetVenueQuestions: setter('venueQuestions'),
    onSetGuestCategories: setter('guestCategories'),
    onSetFamilyPlaces: setter('familyPlaces'),
    onSetBlockedDates: setter('blockedDates'),
    onSetPalette: setter('palette'),
    onSetSupplierTypes: setter('supplierTypes'),
    onSetBudgetTarget: setter('budgetTarget'),
    onSetSongFamilies: setter('songFamilies'),
    onSetWidgetKeys: setter('widgetKeys'),
  }
}
