import { describe, expect, it } from 'vitest'
import { normalizeWidgetKeys, readWidgetKeys, widgetCode, widgetKeyFromHash } from './widgetKeys.ts'

const key = `q83v${'A'.repeat(39)}`

describe('widget keys', () => {
  it('takes a key only from the settings link', () => {
    expect(widgetKeyFromHash(`#/settings?widget=${key}`)).toBe(key)
    expect(widgetKeyFromHash(`#/guests?widget=${key}`)).toBeNull()
    expect(widgetKeyFromHash('#/settings?widget=short')).toBeNull()
    expect(widgetKeyFromHash('#/settings')).toBeNull()
  })

  it('drops anything stored that is not a key and refuses to save it', () => {
    expect(readWidgetKeys([key, key, 5, 'x'])).toEqual([key])
    expect(readWidgetKeys(undefined)).toEqual([])
    expect(() => normalizeWidgetKeys(['x'])).toThrow()
  })

  it('shows a short code for comparing by eye', () => {
    expect(widgetCode(key)).toBe('ABC-DEF')
  })
})
