// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createElement } from 'react'
import type { KnowledgeBaseBinding, KnowledgeSpaceSummary } from '@deepseek-ai/dsh-knowledge-base/types'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { KnowledgeDialog } from '../src/client/KnowledgeDialog'
import { KnowledgePanel } from '../src/client/KnowledgePanel'
import { KnowledgeSessionSection } from '../src/client/KnowledgeSessionSection'
import { en } from '../src/client/locales'

const spaces: KnowledgeSpaceSummary[] = [
  {
    id: 'folder',
    name: 'Policies',
    kind: 'folder',
    parentSpaceId: null,
    description: 'Policy documents',
  },
  {
    id: 'space-a',
    name: 'Refund policy',
    kind: 'space',
    parentSpaceId: 'folder',
    description: 'Refund guidance',
    embeddingModel: 'embedding-a',
  },
  {
    id: 'space-b',
    name: 'Billing',
    kind: 'space',
    parentSpaceId: 'folder',
    description: 'Billing guidance',
  },
]

const binding: KnowledgeBaseBinding = {
  spaceIds: ['space-a'],
  revision: 'revision-1',
  updatedAt: 1,
}

const twoSpaces: KnowledgeBaseBinding = {
  spaceIds: ['space-a', 'space-b'],
  revision: 'revision-2',
  updatedAt: 2,
}

function useTheme<T>(select: (snapshot: {
  revision: number
  active: { colorScheme: 'light' | 'dark' }
  fontFamilies: { text: string }
  fontSizes: { text: number }
}) => T): T {
  return select({
    revision: 1,
    active: { colorScheme: 'light' },
    fontFamilies: { text: 'sans-serif' },
    fontSizes: { text: 14 },
  })
}

function announceReady(frame: HTMLIFrameElement, origin: string): void {
  Object.defineProperty(frame, 'contentWindow', {
    configurable: true,
    value: { postMessage: vi.fn() },
  })
  window.dispatchEvent(new MessageEvent('message', {
    data: { type: 'dsh:knowledge-console-ready', version: 1 },
    origin,
    source: frame.contentWindow,
  }))
}

function translate(key: keyof typeof en, params: Record<string, string | number> = {}): string {
  return Object.entries(params).reduce(
    (text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
    en[key],
  )
}

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('knowledge picker components', () => {
  it('renders a searchable hierarchy and offers retry for a load failure', () => {
    const retry = vi.fn(async () => {})
    const state = {
      open: true,
      loading: false,
      saving: false,
      spaces,
      selected: ['space-a'],
      error: 'load' as const,
      ifRevision: null,
    }
    const props = {
      useDialog: <T,>(select: (value: typeof state) => T): T => select(state),
      dismiss: vi.fn(),
      toggle: vi.fn(),
      selectAll: vi.fn(),
      confirm: vi.fn(async () => false),
      retry,
      maxSpaces: 20,
      errorText: () => 'knowledge API unavailable',
      t: translate,
    }
    render(createElement(KnowledgeDialog, props as never))
    expect(screen.getByText('Could not load knowledge bases')).toBeTruthy()
    expect(screen.getByText('knowledge API unavailable')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(retry).toHaveBeenCalledOnce()
  })

  it('keeps selection in the catalog without a right pane', () => {
    const state = {
      open: true,
      loading: false,
      saving: false,
      spaces,
      selected: ['space-a'],
      error: null,
      ifRevision: null,
    }
    const props = {
      useDialog: <T,>(select: (value: typeof state) => T): T => select(state),
      dismiss: vi.fn(),
      toggle: vi.fn(),
      selectAll: vi.fn(),
      confirm: vi.fn(async () => true),
      retry: vi.fn(async () => {}),
      maxSpaces: 20,
      errorText: () => null,
      t: translate,
    }
    render(createElement(KnowledgeDialog, props as never))
    expect(screen.getAllByRole('checkbox')).toHaveLength(2)
    expect(screen.getAllByText('Policies').length).toBeGreaterThan(0)
    expect(screen.getByText('embedding-a')).toBeTruthy()
    expect(screen.getByRole('checkbox', { name: 'Refund policy' })).toHaveProperty('checked', true)
    expect(screen.getByRole('searchbox', { name: 'Search knowledge' })).toBeTruthy()
    expect(screen.getAllByText('Root', { exact: true }).length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: 'Select all' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeTruthy()
    expect(screen.queryByRole('region', { name: 'Selected knowledge' })).toBeNull()
    expect(screen.queryByText('No knowledge selected')).toBeNull()
    expect(screen.queryByRole('button', { name: /Remove from selected knowledge/u })).toBeNull()
    expect(screen.queryByText(/knowledge bases selected/u)).toBeNull()
    expect(screen.queryByText(/saved for this chat/u)).toBeNull()
  })

  it('keeps the same single catalog when nothing is selected', () => {
    const state = {
      open: true,
      loading: false,
      saving: false,
      spaces,
      selected: [],
      error: null,
      ifRevision: null,
    }
    const props = {
      useDialog: <T,>(select: (value: typeof state) => T): T => select(state),
      dismiss: vi.fn(),
      toggle: vi.fn(),
      selectAll: vi.fn(),
      confirm: vi.fn(async () => true),
      retry: vi.fn(async () => {}),
      maxSpaces: 20,
      errorText: () => null,
      t: translate,
    }
    render(createElement(KnowledgeDialog, props as never))
    expect(screen.getAllByRole('region')).toHaveLength(1)
    expect(screen.getByRole('searchbox', { name: 'Search knowledge' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Select all' })).toBeTruthy()
    expect(screen.queryByText('No knowledge selected')).toBeNull()
  })

  it('keeps save failures and selection limits visible in the single catalog', () => {
    const state = {
      open: true,
      loading: false,
      saving: false,
      spaces,
      selected: ['space-a', 'space-b'],
      error: 'save' as const,
      ifRevision: null,
    }
    const props = {
      useDialog: <T,>(select: (value: typeof state) => T): T => select(state),
      dismiss: vi.fn(),
      toggle: vi.fn(),
      selectAll: vi.fn(),
      confirm: vi.fn(async () => false),
      retry: vi.fn(async () => {}),
      maxSpaces: 2,
      errorText: () => 'knowledge binding unavailable',
      t: translate,
    }
    render(createElement(KnowledgeDialog, props as never))
    expect(screen.getByRole('alert').textContent).toContain('knowledge binding unavailable')
    expect(screen.getByText('Select at most 2 knowledge bases')).toBeTruthy()
    expect(screen.queryByRole('region', { name: 'Selected knowledge' })).toBeNull()
  })

  it('shows zero selected knowledge and opens the picker from the Session panel', () => {
    const open = vi.fn()
    const dismissOverlay = vi.fn()
    const props = {
      useBinding: <T,>(select: (value: KnowledgeBaseBinding | null) => T): T => select(null),
      open,
      presentation: 'docked' as const,
      dismissOverlay,
      t: translate,
    }
    render(createElement(KnowledgeSessionSection, props as never))
    expect(screen.getByText('0 knowledge bases selected')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Manage knowledge selection' }))
    expect(open).toHaveBeenCalledOnce()
    expect(dismissOverlay).not.toHaveBeenCalled()
  })

  it('closes an overlay Session panel before opening the picker', () => {
    const open = vi.fn()
    const dismissOverlay = vi.fn()
    const props = {
      useBinding: <T,>(select: (value: KnowledgeBaseBinding | null) => T): T => select(binding),
      open,
      presentation: 'overlay' as const,
      dismissOverlay,
      t: translate,
    }
    render(createElement(KnowledgeSessionSection, props as never))
    expect(screen.getByText('1 knowledge bases selected')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Manage knowledge selection' }))
    expect(dismissOverlay).toHaveBeenCalledOnce()
    expect(open).toHaveBeenCalledOnce()
  })

  it('shows the actual count for multiple selected knowledge bases', () => {
    const props = {
      useBinding: <T,>(select: (value: KnowledgeBaseBinding | null) => T): T => select(twoSpaces),
      open: vi.fn(),
      presentation: 'docked' as const,
      dismissOverlay: vi.fn(),
      t: translate,
    }
    render(createElement(KnowledgeSessionSection, props as never))
    expect(screen.getByText('2 knowledge bases selected')).toBeTruthy()
  })
})

describe('knowledge management panel', () => {
  it('shows an actionable dependency failure instead of the generic error', async () => {
    const props = {
      usePanel: <T,>(select: (value: {
        url: string
        configured: boolean
        maxSpaces: number
        loading: boolean
        error: 'dependency'
      }) => T): T => select({
        url: '',
        configured: true,
        maxSpaces: 20,
        loading: false,
        error: 'dependency',
      }),
      refresh: vi.fn(async () => {}),
      t: translate,
      useTheme,
    }
    render(createElement(KnowledgePanel, props as never))
    await act(async () => { await Promise.resolve() })
    expect(screen.getByRole('alert').textContent)
      .toContain('Knowledge service dependencies are unavailable')
  })

  it('shows a bounded loading state and exposes an iframe after load', async () => {
    vi.useFakeTimers()
    const panel = {
      url: 'http://knowledge.test/dataset/list',
      configured: true,
      maxSpaces: 20,
      loading: false,
      error: null,
    }
    const props = {
      usePanel: <T,>(select: (value: typeof panel) => T): T => select(panel),
      refresh: vi.fn(async () => {}),
      t: translate,
      useTheme,
    }
    render(createElement(KnowledgePanel, props as never))
    await act(async () => { await Promise.resolve() })
    expect(screen.queryByRole('heading', { name: 'Knowledge' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Open in new window' })).toBeNull()
    expect(screen.getByRole('status').textContent)
      .toContain('Loading the knowledge management workspace…')
    const frame = document.querySelector('iframe')
    expect(frame).not.toBeNull()
    act(() => {
      fireEvent.load(frame!)
      announceReady(frame!, 'http://knowledge.test')
    })
    expect(screen.queryByRole('status')).toBeNull()
    act(() => { vi.advanceTimersByTime(12_000) })
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('offers retry after the frame exceeds its load deadline', async () => {
    vi.useFakeTimers()
    const refresh = vi.fn(async () => {})
    const panel = {
      url: 'http://knowledge.test/dataset/list',
      configured: true,
      maxSpaces: 20,
      loading: false,
      error: null,
    }
    const props = {
      usePanel: <T,>(select: (value: typeof panel) => T): T => select(panel),
      refresh,
      t: translate,
      useTheme,
    }
    render(createElement(KnowledgePanel, props as never))
    await act(async () => { await Promise.resolve() })
    act(() => { vi.advanceTimersByTime(12_000) })
    expect(screen.getByRole('alert').textContent)
      .toContain('The knowledge management workspace failed to load')
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }))
    expect(refresh).toHaveBeenCalledTimes(2)
  })
})
