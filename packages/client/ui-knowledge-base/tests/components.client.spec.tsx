// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createElement } from 'react'
import type { KnowledgeBaseBinding, KnowledgeSpaceSummary } from '@deepseek-ai/dsh-knowledge-base/types'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { KnowledgeDialog } from '../src/client/KnowledgeDialog'
import { KnowledgeDock } from '../src/client/KnowledgeDock'
import { KnowledgePanel } from '../src/client/KnowledgePanel'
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

  it('shows folder paths while exposing checkboxes only for Spaces', () => {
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
    expect(screen.getAllByRole('checkbox')).toHaveLength(2)
    expect(screen.getAllByText('Policies').length).toBeGreaterThan(0)
    expect(screen.getByText('embedding-a')).toBeTruthy()
  })

  it('keeps the failed clear action visible and retryable', async () => {
    const clear = vi.fn(async () => { throw new Error('clear failed') })
    const props = {
      useBinding: <T,>(select: (value: KnowledgeBaseBinding | null) => T): T => select(binding),
      open: vi.fn(),
      clear,
      t: translate,
    }
    render(createElement(KnowledgeDock, props as never))
    fireEvent.click(screen.getByRole('button', { name: 'Clear knowledge selection' }))
    expect((await screen.findByRole('alert')).textContent)
      .toContain('Could not clear the knowledge selection. Try again.')
    expect(clear).toHaveBeenCalledWith('revision-1')
  })
})

describe('knowledge management panel', () => {
  it('shows a bounded loading state and exposes an iframe after load', () => {
    vi.useFakeTimers()
    const panel = {
      url: 'http://knowledge.test/dataset/list',
      configured: true,
      maxSpaces: 20,
      loading: false,
      error: false,
    }
    const props = {
      usePanel: <T,>(select: (value: typeof panel) => T): T => select(panel),
      refresh: vi.fn(async () => {}),
      t: translate,
    }
    render(createElement(KnowledgePanel, props as never))
    expect(screen.getByRole('status').textContent)
      .toContain('Loading the knowledge management workspace…')
    const frame = document.querySelector('iframe')
    expect(frame).not.toBeNull()
    fireEvent.load(frame!)
    expect(screen.queryByRole('status')).toBeNull()
    act(() => { vi.advanceTimersByTime(12_000) })
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('offers retry after the frame exceeds its load deadline', () => {
    vi.useFakeTimers()
    const refresh = vi.fn(async () => {})
    const panel = {
      url: 'http://knowledge.test/dataset/list',
      configured: true,
      maxSpaces: 20,
      loading: false,
      error: false,
    }
    const props = {
      usePanel: <T,>(select: (value: typeof panel) => T): T => select(panel),
      refresh,
      t: translate,
    }
    render(createElement(KnowledgePanel, props as never))
    act(() => { vi.advanceTimersByTime(12_000) })
    expect(screen.getByRole('alert').textContent)
      .toContain('The knowledge management workspace failed to load')
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }))
    expect(refresh).toHaveBeenCalledOnce()
  })
})
