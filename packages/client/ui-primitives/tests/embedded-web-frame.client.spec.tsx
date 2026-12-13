// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EmbeddedWebFrame } from '../src/client/EmbeddedWebFrame.tsx'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('EmbeddedWebFrame', () => {
  it('waits for the child ready signal and posts the active theme', async () => {
    const onRetry = vi.fn()
    const view = render(createElement(EmbeddedWebFrame, {
      url: 'https://knowledge.example.test/team',
      title: 'Team workspace',
      loadingLabel: 'Loading workspace',
      failureLabel: 'Workspace failed',
      retryLabel: 'Retry',
      themeRevision: 3,
      colorScheme: 'dark',
      fontFamily: '"Example Sans", sans-serif',
      fontSize: 14,
      onRetry,
    }))

    expect(screen.getByText('Loading workspace')).toBeTruthy()
    const frame = screen.getByTitle('Team workspace') as HTMLIFrameElement
    const postMessage = vi.fn()
    Object.defineProperty(frame, 'contentWindow', {
      configurable: true,
      value: { postMessage },
    })

    await act(async () => {
      window.dispatchEvent(new MessageEvent('message', {
        data: { type: 'dsh:knowledge-console-ready', version: 1 },
        origin: 'https://knowledge.example.test',
        source: frame.contentWindow,
      }))
    })
    expect(screen.getByText('Loading workspace')).toBeTruthy()
    await act(async () => {
      fireEvent.load(frame)
    })

    await waitFor(() => {
      expect(screen.queryByText('Loading workspace')).toBeNull()
    })
    const themePayload = postMessage.mock.calls.at(-1)?.[0] as Record<string, unknown>
    expect(themePayload).toMatchObject({
      type: 'dsh:knowledge-theme',
      version: 1,
      colorScheme: 'dark',
      fontFamily: '"Example Sans", sans-serif',
      fontSize: 14,
    })
    expect(typeof themePayload.fontLineHeight).toBe('string')
    expect(postMessage).toHaveBeenLastCalledWith(themePayload, 'https://knowledge.example.test')
    view.rerender(createElement(EmbeddedWebFrame, {
      url: 'https://knowledge.example.test/team',
      title: 'Team workspace',
      loadingLabel: 'Loading workspace',
      failureLabel: 'Workspace failed',
      retryLabel: 'Retry',
      themeRevision: 4,
      colorScheme: 'light',
      fontFamily: '"Example Sans", sans-serif',
      fontSize: 15,
      onRetry,
    }))
    await waitFor(() => {
      expect(postMessage).toHaveBeenLastCalledWith(
        expect.objectContaining({
          colorScheme: 'light',
          fontSize: 15,
        }),
        'https://knowledge.example.test',
      )
    })
  })

  it('exposes a retry action after a frame error', () => {
    vi.useFakeTimers()
    const onRetry = vi.fn()
    render(createElement(EmbeddedWebFrame, {
      url: 'https://knowledge.example.test/team',
      title: 'Team workspace',
      loadingLabel: 'Loading workspace',
      failureLabel: 'Workspace failed',
      retryLabel: 'Retry',
      themeRevision: 1,
      colorScheme: 'light',
      fontFamily: 'sans-serif',
      fontSize: 14,
      onRetry,
    }))

    act(() => { vi.advanceTimersByTime(12_000) })
    expect(screen.getByRole('alert').textContent).toContain('Workspace failed')
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(onRetry).toHaveBeenCalledOnce()
  })

  it('ignores a ready message from the wrong frame or origin', async () => {
    const view = render(createElement(EmbeddedWebFrame, {
      url: 'https://knowledge.example.test/team',
      title: 'Team workspace',
      loadingLabel: 'Loading workspace',
      failureLabel: 'Workspace failed',
      retryLabel: 'Retry',
      themeRevision: 1,
      colorScheme: 'light',
      fontFamily: 'sans-serif',
      fontSize: 14,
      onRetry: vi.fn(),
    }))
    const frame = screen.getByTitle('Team workspace') as HTMLIFrameElement
    const postMessage = vi.fn()
    Object.defineProperty(frame, 'contentWindow', {
      configurable: true,
      value: { postMessage },
    })
    await act(async () => {
      fireEvent.load(frame)
      window.dispatchEvent(new MessageEvent('message', {
        data: { type: 'dsh:knowledge-console-ready', version: 1 },
        origin: 'https://attacker.example.test',
        source: frame.contentWindow,
      }))
      window.dispatchEvent(new MessageEvent('message', {
        data: { type: 'dsh:knowledge-console-ready', version: 1 },
        origin: 'https://knowledge.example.test',
        source: window,
      }))
    })
    expect(screen.getByText('Loading workspace')).toBeTruthy()
    expect(postMessage).not.toHaveBeenCalled()
    view.unmount()
  })

  it('validates and forwards a team switch request from the active frame', async () => {
    const onTeamSwitch = vi.fn(async () => {})
    render(createElement(EmbeddedWebFrame, {
      url: 'https://knowledge.example.test/team',
      title: 'Team workspace',
      loadingLabel: 'Loading workspace',
      failureLabel: 'Workspace failed',
      retryLabel: 'Retry',
      themeRevision: 1,
      colorScheme: 'light',
      fontFamily: 'sans-serif',
      fontSize: 14,
      onRetry: vi.fn(),
      onTeamSwitch,
    }))
    const frame = screen.getByTitle('Team workspace') as HTMLIFrameElement
    const postMessage = vi.fn()
    Object.defineProperty(frame, 'contentWindow', {
      configurable: true,
      value: { postMessage },
    })
    await act(async () => {
      fireEvent.load(frame)
      window.dispatchEvent(new MessageEvent('message', {
        data: {
          type: 'dsh:knowledge-team-switch-request',
          version: 1,
          requestId: 'switch-1',
          teamId: 'team-b',
        },
        origin: 'https://attacker.example.test',
        source: frame.contentWindow,
      }))
    })
    expect(onTeamSwitch).not.toHaveBeenCalled()
    await act(async () => {
      window.dispatchEvent(new MessageEvent('message', {
        data: {
          type: 'dsh:knowledge-team-switch-request',
          version: 1,
          requestId: 'switch-1',
          teamId: 'team-b',
        },
        origin: 'https://knowledge.example.test',
        source: frame.contentWindow,
      }))
    })
    await waitFor(() => { expect(onTeamSwitch).toHaveBeenCalledWith('team-b') })
    expect(postMessage).toHaveBeenCalledWith({
      type: 'dsh:knowledge-team-switch-result',
      version: 1,
      requestId: 'switch-1',
      ok: true,
    }, 'https://knowledge.example.test')
  })
})
