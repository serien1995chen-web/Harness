import { Context } from '@deepseek-ai/cordis'
import { describe, expect, it, vi } from 'vitest'
import SkillRegistry from '../src/index'

describe('skill access policies', () => {
  it('hides denied skills from discovery and direct loading', async () => {
    const ctx = new Context()
    await ctx.plugin(SkillRegistry)
    ctx.skills.register({
      name: 'native-skill',
      description: 'Native skill',
      source: 'runtime',
      content: 'Native body.',
    })
    const dispose = ctx.skills.registerAccessPolicy(skill =>
      skill.name !== 'native-skill')

    expect(await ctx.skills.list()).toEqual([])
    expect(await ctx.skills.get('native-skill')).toBeUndefined()
    dispose()
    expect((await ctx.skills.list()).map(skill => skill.name)).toEqual(['native-skill'])
    expect((await ctx.skills.get('native-skill'))?.content).toBe('Native body.')
  })

  it('denies a skill when its access policy fails', async () => {
    const ctx = new Context()
    await ctx.plugin(SkillRegistry)
    ctx.skills.register({
      name: 'remote-skill',
      description: 'Remote skill',
      source: 'runtime',
      content: 'Remote body.',
    })
    const warn = vi.spyOn(ctx.logger, 'warn').mockImplementation(() => undefined)
    ctx.skills.registerAccessPolicy(async () => {
      throw new Error('platform unavailable')
    })
    expect(await ctx.skills.list()).toEqual([])
    expect(warn).toHaveBeenCalled()
  })
})
