import { describe, expect, it } from 'vitest'
import { signDshAssertion } from '../src/dsh-assertion.ts'
import { launchRequestSchema } from '../src/schema.ts'

describe('knowledge DSH identity assertion', () => {
  it('signs account and team identity with a short verifiable payload', () => {
    const token = signDshAssertion({
      accountId: 'account-1',
      name: 'Lin',
      teamId: 'workspace-1',
      target: 'team',
      invitationId: 'invite-1',
      parentOrigin: 'http://127.0.0.1:3080',
    }, '01234567890123456789012345678901')
    expect(token).toMatch(/^dsh1_[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/)
    const payload = token.slice(5).split('.')[0]!
    expect(JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))).toMatchObject({
      version: 1,
      issuer: 'deepseek-harness',
      audience: 'repo-kb',
      accountId: 'account-1',
      name: 'Lin',
      teamId: 'workspace-1',
      target: 'team',
      invitationId: 'invite-1',
      parentOrigin: 'http://127.0.0.1:3080',
    })
  })

  it('requires an exact HTTP parent origin for iframe launches', () => {
    expect(launchRequestSchema.safeParse({
      target: 'team',
      teamId: 'team-a',
      parentOrigin: 'http://127.0.0.1:3080',
    }).success).toBe(true)
    expect(launchRequestSchema.safeParse({
      target: 'team',
      teamId: 'team-a',
      parentOrigin: 'http://127.0.0.1:3080/not-an-origin',
    }).success).toBe(false)
    expect(launchRequestSchema.safeParse({
      target: 'team',
      teamId: 'team-a',
      parentOrigin: 'javascript:alert(1)',
    }).success).toBe(false)
  })
})
