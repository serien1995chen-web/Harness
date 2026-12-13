// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TeamManagementPanel } from '../src/client/TeamManagementPanel.tsx'

afterEach(cleanup)

describe('team management panel', () => {
  it('shows a dependency failure and exposes retry', async () => {
    const getUrl = vi.fn(async () => {
      throw new Error('knowledge-base/dependency-unavailable: PostgreSQL unavailable')
    })
    render(createElement(TeamManagementPanel, {
      getUrl,
      t: (key: string) => key,
      useTheme: <T,>(select: (snapshot: {
        revision: number
        active: { colorScheme: 'light' | 'dark' }
        fontFamilies: { text: string }
        fontSizes: { text: number }
      }) => T): T => select({
        revision: 1,
        active: { colorScheme: 'light' },
        fontFamilies: { text: 'sans-serif' },
        fontSizes: { text: 14 },
      }),
    } as never))
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent)
        .toContain('panel.dependencyUnavailable')
    })
    fireEvent.click(screen.getByRole('button'))
    await waitFor(() => { expect(getUrl).toHaveBeenCalledTimes(2) })
  })

  it('shows the account requirement and exposes a retry', async () => {
    const getUrl = vi.fn(async () => {
      throw new Error('KNOWLEDGE_BASE_ACCOUNT_REQUIRED: sign in')
    })
    render(createElement(TeamManagementPanel, {
      getUrl,
      t: (key: string) => key,
      useTheme: <T,>(select: (snapshot: {
        revision: number
        active: { colorScheme: 'light' | 'dark' }
        fontFamilies: { text: string }
        fontSizes: { text: number }
      }) => T): T => select({
        revision: 1,
        active: { colorScheme: 'light' },
        fontFamilies: { text: 'sans-serif' },
        fontSizes: { text: 14 },
      }),
    } as never))
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('panel.accountRequired')
    })
    fireEvent.click(screen.getByRole('button'))
    await waitFor(() => { expect(getUrl).toHaveBeenCalledTimes(2) })
  })

  it('shows the no-team state for an account with no invitation', async () => {
    render(createElement(TeamManagementPanel, {
      getUrl: vi.fn(async () => {
        throw new Error('KNOWLEDGE_BASE_TEAM_REQUIRED: no team or invitation')
      }),
      t: (key: string) => key,
      useTheme: <T,>(select: (snapshot: {
        revision: number
        active: { colorScheme: 'light' | 'dark' }
        fontFamilies: { text: string }
        fontSizes: { text: number }
      }) => T): T => select({
        revision: 1,
        active: { colorScheme: 'light' },
        fontFamilies: { text: 'sans-serif' },
        fontSizes: { text: 14 },
      }),
    } as never))
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('panel.noTeam')
    })
  })
})
