import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const css = readFileSync(
  fileURLToPath(new URL('../src/client/ProductSkillButton.module.css', import.meta.url)),
  'utf8',
)

function declarations(selector: string): string[] {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const rule = new RegExp(`(?:^|\\})\\s*${escaped}\\s*\\{([^{}]*)\\}`).exec(css)
  if (rule === null) throw new Error(`ProductSkillButton.module.css has no \`${selector}\` rule`)
  return (rule[1] ?? '').split(';').map(part => part.trim()).filter(Boolean)
}

describe('ProductSkillButton.module.css count badge', () => {
  it('centers one- and multi-digit counts on both axes', () => {
    expect(declarations('.count')).toEqual(expect.arrayContaining([
      'display: inline-flex',
      'min-width: 18px',
      'height: 18px',
      'align-items: center',
      'justify-content: center',
      'box-sizing: border-box',
      'font-variant-numeric: tabular-nums',
      'line-height: 1',
    ]))
  })
})
