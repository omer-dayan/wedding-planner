import { describe, expect, it } from 'vitest'
import type { ActivityComment } from './activityComments.ts'
import { notifiesComment, notifiesEvent, postSubscribers } from './notifications.ts'

const comment = (id: string, eventId: string, actorEmail: string): ActivityComment => ({
  id, eventId, actorEmail, text: 'שלום', actorName: actorEmail, actorRole: null, actorPhotoUrl: '', createdAt: '2026-12-08T10:00:00.000Z',
})
const post = { id: 'e1', actorEmail: 'Bride@mail.com' }

describe('post distribution lists', () => {
  it('starts with whoever made the post and adds everyone who comments', () => {
    expect([...postSubscribers(post, 'e1', [comment('c1', 'e1', 'groom@mail.com'), comment('c2', 'e2', 'other@mail.com')])]).toEqual(['bride@mail.com', 'groom@mail.com'])
  })

  it('tells the post author and earlier commenters about a reply, but nobody about their own comment', () => {
    const earlier = [comment('c1', 'e1', 'groom@mail.com')]
    const reply = comment('c2', 'e1', 'dad@mail.com')
    expect(notifiesComment(reply, 'bride@mail.com', [post], earlier)).toBe(true)
    expect(notifiesComment(reply, 'groom@mail.com', [post], earlier)).toBe(true)
    expect(notifiesComment(reply, 'mom@mail.com', [post], earlier)).toBe(false)
    expect(notifiesComment(reply, 'dad@mail.com', [post], earlier)).toBe(false)
  })

  it('tells me about new posts by other people only', () => {
    expect(notifiesEvent({ actorEmail: 'groom@mail.com' }, 'bride@mail.com')).toBe(true)
    expect(notifiesEvent({ actorEmail: 'Bride@mail.com' }, 'bride@mail.com')).toBe(false)
  })
})
