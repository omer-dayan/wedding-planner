import { readFileSync } from 'node:fs'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, it } from 'vitest'

// Runs against the Firestore emulator: npm run test:rules
const KEY = 'A'.repeat(43)
const OTHER_KEY = 'B'.repeat(43)
const feed = { weddingId: 'w1', epk: 'C'.repeat(43), iv: 'D'.repeat(16), data: 'E'.repeat(200) }
let env: RulesTestEnvironment

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-wedding', firestore: { rules: readFileSync('firestore.rules', 'utf8') } })
})
afterAll(() => env?.cleanup())

const as = (email: string) => env.authenticatedContext(email, { email, email_verified: true }).firestore()

beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore()
    const base = { name: 'x', createdAt: 'a', updatedAt: 'a' }
    await setDoc(doc(db, 'weddings/w1'), { ...base, ownerEmail: 'groom@x.com', memberEmails: ['groom@x.com', 'father@x.com'], memberRoles: { 'father@x.com': 'groom_father' }, widgetKeys: [KEY] })
    await setDoc(doc(db, 'weddings/w2'), { ...base, ownerEmail: 'stranger@x.com', memberEmails: ['stranger@x.com'], widgetKeys: [KEY] })
  })
})

it('lets the couple publish only for an approved widget, and only ciphertext', async () => {
  await assertSucceeds(setDoc(doc(as('groom@x.com'), 'widgetFeeds', KEY), feed))
  await assertSucceeds(setDoc(doc(as('groom@x.com'), 'widgetFeeds', KEY), { ...feed, data: 'F'.repeat(100) }))
  await assertFails(setDoc(doc(as('groom@x.com'), 'widgetFeeds', OTHER_KEY), feed))
  await assertFails(setDoc(doc(as('groom@x.com'), 'widgetFeeds', KEY), { ...feed, name: 'plain text' }))
})

it('keeps relatives, strangers and signed-out visitors from writing', async () => {
  await assertFails(setDoc(doc(as('father@x.com'), 'widgetFeeds', KEY), feed))
  await assertFails(setDoc(doc(env.unauthenticatedContext().firestore(), 'widgetFeeds', KEY), feed))
  await assertSucceeds(setDoc(doc(as('groom@x.com'), 'widgetFeeds', KEY), feed))
  await assertFails(setDoc(doc(as('stranger@x.com'), 'widgetFeeds', KEY), { ...feed, weddingId: 'w2' }))
  await assertFails(deleteDoc(doc(as('stranger@x.com'), 'widgetFeeds', KEY)))
  await assertSucceeds(deleteDoc(doc(as('groom@x.com'), 'widgetFeeds', KEY)))
})

it('lets anyone fetch one exact address, never the list or the wedding', async () => {
  const visitor = env.unauthenticatedContext().firestore()
  await assertSucceeds(getDoc(doc(visitor, 'widgetFeeds', OTHER_KEY)))
  await assertFails(getDocs(collection(visitor, 'widgetFeeds')))
  await assertFails(getDocs(collection(as('groom@x.com'), 'widgetFeeds')))
  await assertFails(getDoc(doc(visitor, 'weddings/w1')))
})

it('lets only the couple approve a widget', async () => {
  await assertSucceeds(updateDoc(doc(as('groom@x.com'), 'weddings/w1'), { widgetKeys: [KEY, OTHER_KEY], updatedAt: 'b' }))
  await assertFails(updateDoc(doc(as('father@x.com'), 'weddings/w1'), { widgetKeys: [OTHER_KEY], updatedAt: 'b' }))
})
