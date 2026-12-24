import { createHmac, randomUUID } from 'node:crypto'

export interface DshAssertionInput {
  readonly accountId: string
  readonly name: string
  readonly avatarUrl?: string | null
  readonly teamId: string
  readonly target?: 'knowledge' | 'team' | 'skills'
  readonly invitationId?: string
  readonly parentOrigin?: string
  readonly lifetimeSeconds?: number
}

/** Sign the short-lived identity assertion consumed by the knowledge platform. */
export function signDshAssertion(input: DshAssertionInput, secret: string): string {
  const issuedAt = Math.floor(Date.now() / 1000)
  const payload = Buffer.from(JSON.stringify({
    version: 1,
    issuer: 'deepseek-harness',
    audience: 'repo-kb',
    accountId: input.accountId,
    name: input.name,
    ...(input.avatarUrl === undefined ? {} : { avatarUrl: input.avatarUrl }),
    teamId: input.teamId,
    ...(input.target === undefined ? {} : { target: input.target }),
    ...(input.invitationId === undefined ? {} : { invitationId: input.invitationId }),
    ...(input.parentOrigin === undefined ? {} : { parentOrigin: input.parentOrigin }),
    jti: randomUUID(),
    issuedAt,
    expiresAt: issuedAt + (input.lifetimeSeconds ?? 60),
  }), 'utf8').toString('base64url')
  const signature = createHmac('sha256', secret).update(payload).digest('base64url')
  return `dsh1_${payload}.${signature}`
}
