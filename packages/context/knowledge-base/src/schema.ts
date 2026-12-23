import { z } from 'zod'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {
  KnowledgeBaseBinding,
  ProductSkillBinding,
  ResolvedProductSkill,
} from './types.ts'

const spaceId = z.string().min(1)
const timestamp = z.number().int().nonnegative()
const sessionId = z.string().min(1).transform(value => value as SessionId)

/** Persisted and projected per-Session knowledge selection. */
export const bindingSchema: z.ZodType<KnowledgeBaseBinding> = z.object({
  teamId: z.string().min(1).optional(),
  spaceIds: z.array(spaceId).max(20),
  revision: z.string().min(1),
  updatedAt: timestamp,
}).strict()

const productSkillReferenceSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['market', 'personal']),
  version: z.number().int().positive(),
  name: z.string().min(1),
}).strict()

/** Persisted and projected per-Session product skill selection. */
export const productSkillBindingSchema: z.ZodType<ProductSkillBinding> = z.object({
  teamId: z.string().min(1),
  skills: z.array(productSkillReferenceSchema).max(12),
  revision: z.string().min(1),
  updatedAt: timestamp,
}).strict()

/** Remote request replacing one Session's product skill selection. */
export const productSkillBindRequestSchema = z.object({
  sessionId,
  teamId: z.string().min(1).optional(),
  skills: z.array(productSkillReferenceSchema).max(12),
  ifRevision: z.string().min(1).nullable(),
}).strict().superRefine((value, context) => {
  if (new Set(value.skills.map(skill => skill.id)).size !== value.skills.length) {
    context.addIssue({
      code: 'custom',
      path: ['skills'],
      message: 'skill ids must be unique',
    })
  }
})

/** Remote request listing selectable personal skills. */
export const productSkillsRequestSchema = z.object({
  sessionId,
  teamId: z.string().min(1).optional(),
}).strict()

/** Remote request clearing one Session's product skill selection. */
export const productSkillClearRequestSchema = z.object({
  sessionId,
  ifRevision: z.string().min(1).nullable(),
}).strict()

/** Remote request starting a fresh Session with one enabled skill. */
export const productSkillLaunchRequestSchema = z.object({
  sessionId,
  teamId: z.string().min(1).optional(),
  skillId: z.string().min(1),
}).strict()

/** Browser-safe product skill row. */
export const productSkillSummarySchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['market', 'personal']),
  source: z.enum(['market', 'upload', 'generated']),
  name: z.string().min(1),
  description: z.string(),
  version: z.number().int().nonnegative(),
  enabled: z.boolean(),
  installed: z.boolean(),
}).strict()

/** Resolved immutable files and definition for one selected skill. */
export const resolvedProductSkillSchema: z.ZodType<ResolvedProductSkill> = z.object({
  id: z.string().min(1),
  kind: z.enum(['market', 'personal']),
  name: z.string().min(1),
  description: z.string(),
  version: z.number().int().positive(),
  files: z.array(z.object({
    path: z.string().min(1),
    contentBase64: z.string(),
  }).strict()).min(1),
}).strict()

/** Remote request naming the live Session whose picker is open. */
export const spacesRequestSchema = z.object({
  sessionId,
  teamId: z.string().min(1).optional(),
}).strict()

/** Remote request replacing one Session's selected knowledge Spaces. */
export const bindRequestSchema = z.object({
  sessionId,
  teamId: z.string().min(1).optional(),
  spaceIds: z.array(spaceId).min(1).max(20),
  ifRevision: z.string().min(1).nullable(),
}).strict().superRefine((value, context) => {
  if (new Set(value.spaceIds).size !== value.spaceIds.length) {
    context.addIssue({
      code: 'custom',
      path: ['spaceIds'],
      message: 'spaceIds must be unique',
    })
  }
})

/** Remote request clearing one Session's binding at an observed revision. */
export const clearRequestSchema = z.object({
  sessionId,
  ifRevision: z.string().min(1).nullable(),
}).strict()

/** Browser-safe accessible folder or Space summary. */
export const spaceSummarySchema = z.object({
  id: spaceId,
  name: z.string().min(1),
  kind: z.enum(['space', 'folder']),
  parentSpaceId: z.string().nullable(),
  description: z.string(),
  embeddingModel: z.string().min(1).optional(),
}).strict()

/** Browser-safe accessible knowledge hierarchy. */
export const spacesValueSchema = z.object({
  spaces: z.array(spaceSummarySchema),
}).strict()

/** Browser-safe knowledge management settings. */
export const infoValueSchema = z.object({
  configured: z.boolean(),
  uiUrl: z.string().min(1),
  teamUiUrl: z.string().min(1),
  skillUiUrl: z.string().min(1),
  maxSpaces: z.number().int().min(1).max(20),
}).strict()

export const launchRequestSchema = z.object({
  target: z.enum(['knowledge', 'team', 'skills']),
  teamId: z.string().min(1),
  invitationId: z.string().min(1).optional(),
  parentOrigin: z.url().refine((value) => {
    try {
      const url = new URL(value)
      return (
        (url.protocol === 'http:' || url.protocol === 'https:') &&
        url.origin === value.replace(/\/$/u, '')
      )
    } catch {
      return false
    }
  }, { message: 'parentOrigin must be an HTTP origin' }),
}).strict()

export const launchValueSchema = z.object({
  url: z.string().min(1),
}).strict()

export const teamSummarySchema = z.object({
  teamId: z.string().min(1),
  name: z.string().min(1),
  ownerMemberId: z.string().min(1).optional(),
  memberId: z.string().min(1).optional(),
  status: z.enum(['active', 'archived', 'pending']).optional(),
  expiresAt: z.string().min(1).optional(),
}).strict()

export const teamsValueSchema = z.object({
  teams: z.array(teamSummarySchema).max(100),
  invitations: z.array(teamSummarySchema).max(100),
}).strict()

/** Public chat evidence fragment without internal document fields. */
export const fragmentSchema = z.object({
  citationId: z.string().min(1),
  knowledgeSpaceId: spaceId,
  knowledgeSpaceName: z.string().min(1),
  sourceId: spaceId,
  sourceName: z.string().min(1),
  segmentId: spaceId,
  title: z.string().min(1),
  text: z.string().min(1),
  score: z.number(),
  sourceUrl: z.url().refine(value => /^https?:\/\//i.test(value)).nullable(),
}).strict()

/** One selected Space omitted from a partial retrieval response. */
export const retrievalFailureSchema = z.object({
  knowledgeSpaceId: spaceId,
  code: z.string().min(1).max(64),
  reason: z.string().min(1).max(128),
}).strict()

/** Validated chat retrieval payload consumed by the Host prompt injector. */
export const retrievalSchema = z.object({
  searchId: z.string().min(1),
  partial: z.boolean(),
  degraded: z.array(z.string()),
  fragments: z.array(fragmentSchema),
  failedSpaces: z.array(retrievalFailureSchema).max(20),
  contextText: z.string().min(1),
  durationMs: timestamp,
}).strict()
