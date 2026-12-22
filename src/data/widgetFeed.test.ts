import { expect, it } from 'vitest'
import type { WidgetSummary } from '../domain/widgetSummary.ts'
import { fromBase64Url, sealSummary, toBase64Url } from './widgetFeed.ts'

const summary: WidgetSummary = {
  v: 1, date: '2027-06-17',
  guests: { invited: 10, attending: 3, maybe: 4, pending: 2, declined: 1 },
  tasks: { open: 1, done: 0, next: [{ title: 'לסגור צלם', urgent: true, due: '' }] },
  budget: { target: 150000, expected: 13000, paid: 6000 },
}

async function open(pair: CryptoKeyPair, sealed: { epk: string; iv: string; data: string }) {
  const { subtle } = crypto
  const own = new Uint8Array(await subtle.exportKey('raw', pair.publicKey))
  const publicKey = await subtle.importKey('raw', fromBase64Url(sealed.epk), { name: 'X25519' }, false, [])
  const shared = await subtle.deriveBits({ name: 'X25519', public: publicKey }, pair.privateKey, 256)
  const material = await subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey'])
  const salt = new Uint8Array([...fromBase64Url(sealed.epk), ...own])
  const key = await subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: new TextEncoder().encode('wedding-widget/1') }, material, { name: 'AES-GCM', length: 256 }, false, ['decrypt'])
  return JSON.parse(new TextDecoder().decode(await subtle.decrypt({ name: 'AES-GCM', iv: fromBase64Url(sealed.iv) }, key, fromBase64Url(sealed.data)))) as unknown
}

const newPair = async () => await crypto.subtle.generateKey({ name: 'X25519' }, true, ['deriveBits']) as CryptoKeyPair

it('opens with the widget key and with no other', async () => {
  const pair = await newPair()
  const key = toBase64Url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)))
  const sealed = await sealSummary(summary, key)
  expect(await open(pair, sealed)).toEqual(summary)
  expect(sealed.epk).toMatch(/^[A-Za-z0-9_-]{43}$/)
  expect(sealed.iv).toMatch(/^[A-Za-z0-9_-]{16}$/)
  await expect(open(await newPair(), sealed)).rejects.toThrow()
  expect((await sealSummary(summary, key)).data).not.toBe(sealed.data)
})
