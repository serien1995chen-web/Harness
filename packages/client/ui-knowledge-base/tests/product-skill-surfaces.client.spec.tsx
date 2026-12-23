// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ProductSkillButton } from '../src/client/ProductSkillButton'
import { ProductSkillDialog } from '../src/client/SkillDialog'

afterEach(cleanup)

const skills = [
  { name: 'skill-creator', description: 'Create reusable skills', modelInvocable: true },
  { name: 'weekly-report', description: 'Summarize updates', modelInvocable: false },
]

const t = (key: string, params?: { name?: string }) =>
  params?.name === undefined ? key : `${key}:${params.name}`

describe('product skill composer surfaces', () => {
  it('counts atomic skill references in the composer and toggles the picker', () => {
    const toggle = vi.fn()
    render(createElement(ProductSkillButton, {
      useDialog: (select: (state: { open: boolean }) => unknown) => select({ open: false }),
      useInput: (select: (state: {
        occurrences: readonly { source: string }[]
      }) => unknown) => select({
        occurrences: [{ source: 'skill' }, { source: 'skill' }, { source: 'reference' }],
      }),
      toggle,
      t,
    } as never))
    const button = screen.getByRole('button', { name: 'commandLabel' })
    expect(button.textContent).toContain('2')
    fireEvent.click(button)
    expect(toggle).toHaveBeenCalledOnce()
  })

  it('chooses one skill directly without a checkbox selection step', () => {
    const choose = vi.fn()
    render(createElement(ProductSkillDialog, {
      useDialog: (select: (state: {
        open: boolean
        loading: boolean
        skills: typeof skills
        error: null
      }) => unknown) => select({ open: true, loading: false, skills, error: null }),
      dismiss: vi.fn(),
      choose,
      retry: vi.fn(),
      errorDetail: () => null,
      t: (key: string, params?: { count?: number }) =>
        key === 'summary' ? `技能（${params?.count}）` : key,
    } as never))
    expect(screen.getByText('技能（2）')).toBeDefined()
    expect(screen.queryByRole('checkbox')).toBeNull()
    fireEvent.click(screen.getByRole('option', { name: /skill-creator/ }))
    expect(choose).toHaveBeenCalledWith('skill-creator')
  })
})
