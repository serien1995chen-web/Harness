import { describe, expect, it } from 'vitest'
import { classifyCiPrScope, renderGithubOutput } from './ci-pr-scope.ts'

describe('pull-request CI scope', () => {
  it('keeps documentation-only changes in the docs lane', () => {
    expect(classifyCiPrScope(['docs/guide.md', 'README.zh.md'])).toEqual({
      docs: true,
      docsOnly: true,
      knowledge: false,
      web: false,
    })
  })

  it('selects knowledge and web together for the picker implementation', () => {
    expect(classifyCiPrScope([
      'packages/context/knowledge-base/src/service.ts',
      'packages/client/ui-knowledge-base/tests/components.client.spec.tsx',
    ])).toEqual({ docs: false, docsOnly: false, knowledge: true, web: true })
  })

  it.each([
    [['python/sdk/pyproject.toml'], { docs: false, knowledge: false, web: false }],
    [['apps/desktop/src/main.ts'], { docs: false, knowledge: false, web: false }],
    [['packages/core/agent/src/index.ts'], { docs: false, knowledge: false, web: false }],
    [['packages/client/ui-chat/src/index.ts'], { docs: false, knowledge: false, web: true }],
  ])('selects optional lanes for %j', (paths, expected) => {
    expect(classifyCiPrScope(paths)).toMatchObject(expected)
  })

  it('keeps repository-wide inputs in the always-on core verification', () => {
    expect(classifyCiPrScope(['pnpm-lock.yaml'])).toEqual({
      docs: false,
      docsOnly: false,
      knowledge: false,
      web: false,
    })
  })

  it('does not classify an empty change set as documentation-only', () => {
    expect(classifyCiPrScope([])).toEqual({
      docs: false,
      docsOnly: false,
      knowledge: false,
      web: false,
    })
  })

  it('renders GitHub Actions outputs', () => {
    expect(renderGithubOutput(classifyCiPrScope(['docs/guide.md']))).toContain('docsOnly=true\n')
  })
})
