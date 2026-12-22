import type { WidgetSummary } from '../domain/widgetSummary.ts'

/** What is stored publicly: readable by anyone with the address, useless without the widget's private key. */
export interface SealedSummary {
  epk: string
  iv: string
  data: string
}

export interface WidgetFeeds {
  save(key: string, sealed: SealedSummary): Promise<void>
  remove(key: string): Promise<void>
}

const INFO = 'wedding-widget/1'

export function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (char) => char.charCodeAt(0))
}

/**
 * Encrypts the summary for one widget: a fresh X25519 key per message, HKDF-SHA-256, AES-256-GCM.
 * Only the private key inside that widget opens it. The app itself cannot read it back.
 */
export async function sealSummary(summary: WidgetSummary, widgetKey: string): Promise<SealedSummary> {
  const { subtle } = crypto
  const recipient = fromBase64Url(widgetKey)
  const publicKey = await subtle.importKey('raw', recipient, { name: 'X25519' }, false, [])
  const ephemeral = await subtle.generateKey({ name: 'X25519' }, true, ['deriveBits']) as CryptoKeyPair
  const epk = new Uint8Array(await subtle.exportKey('raw', ephemeral.publicKey))
  const shared = await subtle.deriveBits({ name: 'X25519', public: publicKey }, ephemeral.privateKey, 256)
  const material = await subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey'])
  const salt = new Uint8Array(64)
  salt.set(epk)
  salt.set(recipient, 32)
  const key = await subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt, info: new TextEncoder().encode(INFO) },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt'],
  )
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = await subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(summary)))
  return { epk: toBase64Url(epk), iv: toBase64Url(iv), data: toBase64Url(new Uint8Array(data)) }
}
