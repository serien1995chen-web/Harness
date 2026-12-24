import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { extractTextContent } from '@deepseek-ai/dsh-llm/message'
import {
  materializeProductSkills,
  productSkillBody,
  productSkillContextMessages,
} from '../src/product-prompt'
import type { ResolvedProductSkill } from '../src/types'

const skill: ResolvedProductSkill = {
  id: 'skill_weekly',
  kind: 'personal',
  name: 'Weekly report',
  description: 'Summarize verified updates.',
  version: 1,
  files: [
    {
      path: 'SKILL.md',
      contentBase64: Buffer.from('---\nname: weekly-report\ndescription: Summarize verified updates.\n---\n# Weekly').toString('base64'),
    },
    {
      path: 'references/checklist.txt',
      contentBase64: Buffer.from('check facts').toString('base64'),
    },
  ],
}

describe('product skill prompt context', () => {
  it('extracts the instruction body supplied to the native skill loader', () => {
    expect(productSkillBody('---\nname: weekly-report\ndescription: Weekly\n---\n\n# Weekly')).toBe('# Weekly')
  })

  it('materializes immutable resources and includes only selected skills', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dsh-product-skill-test-'))
    try {
      const roots = await materializeProductSkills(root, [skill])
      const resourceRoot = roots.get('skill_weekly@1')
      expect(resourceRoot).toBeDefined()
      expect(await readFile(join(resourceRoot!, 'references/checklist.txt'), 'utf8')).toBe('check facts')
      expect((await stat(join(resourceRoot!, 'SKILL.md'))).mode & 0o222).toBe(0)
      const [message] = productSkillContextMessages([skill], roots, [])
      const text = extractTextContent(message!.content, { separator: '\n' })
      expect(text).toContain('Weekly report')
      expect(text).toContain('selecting a skill does not grant execution permission')
      expect(text).toContain('skill_weekly')
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('adds an explicit revocation notice instead of retaining stale instructions', () => {
    const [notice] = productSkillContextMessages([], new Map(), ['skill_deleted'])
    expect(extractTextContent(notice!.content, { separator: '\n' }))
      .toContain('must not be used in this or later steps')
  })
})
