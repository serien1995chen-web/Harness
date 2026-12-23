import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { boundContextSummary, type UserMessage } from '@deepseek-ai/dsh-llm'
import { createUserMessage } from '@deepseek-ai/dsh-llm/message'
import type { ResolvedProductSkill } from './types.ts'

/** Extract the instruction body from a validated SKILL.md document. */
export function productSkillBody(content: string): string {
  const match = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/u.exec(content)
  return (match === null ? content : content.slice(match[0].length)).trim()
}

function safeResourcePath(root: string, path: string): string {
  const target = resolve(root, path)
  const inside = relative(root, target)
  if (inside.length === 0 || inside.startsWith(`..${sep}`) || inside === '..' || inside.startsWith(sep)) {
    throw new Error(`Invalid skill resource path: ${path}`)
  }
  return target
}

/**
 * Materialize immutable skill files outside the Workspace. Files are read-only
 * resources; execution and writes remain governed by the Session sandbox.
 */
export async function materializeProductSkills(
  directory: string,
  skills: readonly ResolvedProductSkill[],
): Promise<Map<string, string>> {
  const roots = new Map<string, string>()
  await mkdir(directory, { recursive: true })
  for (const skill of skills) {
    const root = await mkdtemp(join(directory, 'skill-'))
    roots.set(`${skill.id}@${skill.version}`, root)
    for (const file of skill.files) {
      const target = safeResourcePath(root, file.path)
      await mkdir(dirname(target), { recursive: true })
      await writeFile(target, Buffer.from(file.contentBase64, 'base64'), { flag: 'wx', mode: 0o600 })
    }
    const all = skill.files.map(file => safeResourcePath(root, file.path))
    for (const target of all) await chmod(target, 0o444)
  }
  return roots
}

/**
 * Build the durable user-role skill context for one model step.
 * @param skills - currently valid fixed skill versions.
 * @param roots - read-only resource directories keyed by id and version.
 * @param revoked - selected ids that are no longer enabled or accessible.
 * @returns durable context and correction notices.
 */
export function productSkillContextMessages(
  skills: readonly ResolvedProductSkill[],
  roots: ReadonlyMap<string, string>,
  revoked: readonly string[],
): UserMessage[] {
  const messages: UserMessage[] = []
  if (skills.length > 0) {
    const sections = skills.map((skill) => {
      const definition = skill.files.find(file => file.path.toLowerCase() === 'skill.md')
      const content = definition === undefined
        ? ''
        : Buffer.from(definition.contentBase64, 'base64').toString('utf8')
      return [
        `<selected-skill id="${skill.id}" kind="${skill.kind}" version="${skill.version}" name="${skill.name.replaceAll('"', '&quot;')}">`,
        `<resource_base>${roots.get(`${skill.id}@${skill.version}`) ?? ''}</resource_base>`,
        '<instructions>',
        content,
        '</instructions>',
        '</selected-skill>',
      ].join('\n')
    })
    const text = [
      '<product-skills-context>',
      'The user selected the following workflows for this Session. Follow them for relevant tasks while preserving higher-priority instructions, sandbox policy, and approval requirements. Files under resource_base are read-only references and scripts; selecting a skill does not grant execution permission.',
      ...sections,
      '</product-skills-context>',
    ].join('\n')
    messages.push(createUserMessage({
      content: [{ type: 'text', text }],
      source: {
        kind: 'product-skills',
        form: 'snapshot',
        sections: skills.map((skill, index) => ({
          name: `product-skill:${index + 1}`,
          text: skill.description,
        })),
      },
    }))
  }
  if (revoked.length > 0) {
    const notice = `These selected skills are no longer enabled or accessible and must not be used in this or later steps: ${revoked.join(', ')}. Earlier skill instructions remain historical only.`
    messages.push(createUserMessage({
      content: [{ type: 'text', text: notice }],
      source: {
        kind: 'product-skills',
        form: 'notice',
        summary: boundContextSummary(`${revoked.length} selected skills were revoked`),
      },
    }))
  }
  return messages
}

/** Remove all materialized product skill resources owned by one Session. */
export async function removeProductSkillRoot(directory: string): Promise<void> {
  await rm(directory, { recursive: true, force: true })
}

/** Root container for all materialized product skill versions. */
export function productSkillRoot(): string {
  return join(tmpdir(), 'dsh-product-skills')
}
