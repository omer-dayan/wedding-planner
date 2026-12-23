import { readFileSync } from 'node:fs'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { deleteDoc, doc, getDoc, setDoc } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, it } from 'vitest'

// Runs against the Firestore emulator: npm run test:rules
let env: RulesTestEnvironment
const contract = {
  kind: 'contract', ownerType: 'supplier', ownerId: 's1', name: 'חוזה.pdf', mimeType: 'application/pdf', size: 2048, chunkCount: 1,
  addedByEmail: 'groom@x.com', createdAt: '2026-12-22T10:00:00.000Z',
}

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-wedding', firestore: { rules: readFileSync('firestore.rules', 'utf8') } })
})
afterAll(() => env?.cleanup())

const as = (email: string) => env.authenticatedContext(email, { email, email_verified: true }).firestore()

beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'weddings/w1'), {
      name: 'x', createdAt: 'a', updatedAt: 'a', ownerEmail: 'groom@x.com',
      memberEmails: ['groom@x.com', 'bride@x.com', 'father@x.com'],
      memberRoles: { 'bride@x.com': 'bride', 'father@x.com': 'groom_father' },
    })
  })
})

it('lets the couple store, read and delete a contract and its pieces', async () => {
  await assertSucceeds(setDoc(doc(as('groom@x.com'), 'weddings/w1/contracts/c1/chunks/0'), { index: 0, data: 'QUJD' }))
  await assertSucceeds(setDoc(doc(as('groom@x.com'), 'weddings/w1/contracts/c1'), contract))
  await assertSucceeds(getDoc(doc(as('bride@x.com'), 'weddings/w1/contracts/c1')))
  await assertSucceeds(getDoc(doc(as('bride@x.com'), 'weddings/w1/contracts/c1/chunks/0')))
  await assertSucceeds(deleteDoc(doc(as('bride@x.com'), 'weddings/w1/contracts/c1')))
})

it('keeps contracts from relatives and outsiders', async () => {
  await assertSucceeds(setDoc(doc(as('groom@x.com'), 'weddings/w1/contracts/c1'), contract))
  await assertFails(getDoc(doc(as('father@x.com'), 'weddings/w1/contracts/c1')))
  await assertFails(setDoc(doc(as('father@x.com'), 'weddings/w1/contracts/c2'), { ...contract, addedByEmail: 'father@x.com' }))
  await assertFails(getDoc(doc(as('stranger@x.com'), 'weddings/w1/contracts/c1')))
})

it('rejects oversized pieces and contract details with extra fields', async () => {
  await assertFails(setDoc(doc(as('groom@x.com'), 'weddings/w1/contracts/c1/chunks/0'), { index: 0, data: 'A'.repeat(900_001) }))
  await assertFails(setDoc(doc(as('groom@x.com'), 'weddings/w1/contracts/c1'), { ...contract, url: 'https://x' }))
  await assertFails(setDoc(doc(as('groom@x.com'), 'weddings/w1/contracts/c1'), { ...contract, kind: 'invoice' }))
  await assertSucceeds(setDoc(doc(as('groom@x.com'), 'weddings/w1/contracts/c2'), { ...contract, kind: 'receipt' }))
  await assertSucceeds(setDoc(doc(as('groom@x.com'), 'weddings/w1/contracts/c3'), { ...contract, kind: 'receipt', ownerType: 'expense', ownerId: 'e1' }))
  await assertFails(setDoc(doc(as('groom@x.com'), 'weddings/w1/contracts/c4'), { ...contract, ownerType: 'guest' }))
  await assertFails(setDoc(doc(as('groom@x.com'), 'weddings/w1/contracts/c1'), { ...contract, addedByEmail: 'bride@x.com' }))
})
