import { ValidationError } from './errors.ts'

export const MAX_WIDGET_KEYS = 5

/** An X25519 public key, base64url. It can only encrypt; the private half never leaves the widget's phone. */
export function isWidgetKey(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value)
}

export function readWidgetKeys(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter(isWidgetKey))].slice(0, MAX_WIDGET_KEYS) : []
}

export function normalizeWidgetKeys(value: readonly string[]): string[] {
  const keys = [...new Set(value)]
  if (keys.length > MAX_WIDGET_KEYS || !keys.every(isWidgetKey)) throw new ValidationError(['widget-keys'])
  return keys
}

/** The key that the widget's Connect button passes along: `#/settings?widget=<key>`. */
export function widgetKeyFromHash(hash: string): string | null {
  const [path, query = ''] = hash.replace(/^#\/?/, '').split('?')
  const key = path === 'settings' ? new URLSearchParams(query).get('widget') : null
  return isWidgetKey(key) ? key : null
}

/** A short code that both the widget and the app show, so the person can see that they match. */
export function widgetCode(key: string): string {
  const bytes = atob(key.slice(0, 4).replace(/-/g, '+').replace(/_/g, '/'))
  const hex = [...bytes].map((char) => char.charCodeAt(0).toString(16).padStart(2, '0')).join('').toUpperCase()
  return `${hex.slice(0, 3)}-${hex.slice(3)}`
}
