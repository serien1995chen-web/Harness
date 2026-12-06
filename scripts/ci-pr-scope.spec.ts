import { describe, expect, it } from 'vitest'
import { classifyCiPrScope, renderGithubOutput } from './ci-pr-scope.ts'

describe('pull-request CI scope', () => {
  it('keeps documentation-only changes out of full platform lanes', () => {
    expect(classifyCiPrScope(['docs/guide.md', 'README.zh.md'])).toEqual({
      docs: true,
      docsOnly: true,
      knowledge: false,
      web: false,
      python: false,
      windows: false,
      native: false,
      release: false,
      linux: false,
    })
  })

  it('selects focused knowledge lanes without the complete Web snapshot corpus', () => {
    expect(classifyCiPrScope([
      'packages/context/knowledge-base/src/service.ts',
      'packages/client/ui-knowledge-base/tests/components.client.spec.tsx',
    ])).toMatchObject({ knowledge: true, web: true, linux: false })
  })

  it.each([
    [['python/sdk/pyproject.toml'], { python: true }],
    [['apps/desktop/src/main.ts'], { windows: true, release: false }],
    [['native/system/packages/linux-x64/src/index.ts'], { native: true, windows: true, release: false }],
    [['packages/core/agent/src/index.ts'], { linux: true }],
  ])('selects the owning subsystem for %j', (paths, expected) => {
    expect(classifyCiPrScope(paths)).toMatchObject(expected)
  })

  it('falls back to every lane for repository-wide inputs', () => {
    expect(classifyCiPrScope(['pnpm-lock.yaml'])).toEqual({
      docs: true,
      docsOnly: false,
      knowledge: true,
      web: true,
      python: true,
      windows: true,
      native: true,
      release: true,
      linux: true,
    })
  })

  it('renders GitHub Actions outputs', () => {
    expect(renderGithubOutput(classifyCiPrScope(['docs/guide.md']))).toContain('docsOnly=true\n')
  })
})
