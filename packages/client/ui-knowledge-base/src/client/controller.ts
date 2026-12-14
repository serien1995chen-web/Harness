import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-knowledge-base/remote'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type {
  KnowledgeBaseBinding,
  KnowledgeSpaceSummary,
  KnowledgeTeamSummary,
} from '@deepseek-ai/dsh-knowledge-base/types'

/** Browser state for one Session's knowledge picker. */
export interface KnowledgeDialogState {
  readonly open: boolean
  readonly loading: boolean
  readonly saving: boolean
  readonly spaces: readonly KnowledgeSpaceSummary[]
  readonly teams?: readonly KnowledgeTeamSummary[]
  readonly teamId?: string
  readonly selected: readonly string[]
  readonly error: 'load' | 'save' | null
  readonly ifRevision: string | null
}

const EMPTY: KnowledgeDialogState = Object.freeze({
  open: false,
  loading: false,
  saving: false,
  spaces: [],
  teams: [],
  teamId: '',
  selected: [],
  error: null,
  ifRevision: null,
})

function failureText(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim().length > 0) return error.message
  return fallback
}

function remoteValue<T>(result: RemoteResult<T>): T {
  if (!result.ok) {
    throw new Error(`${result.error.code}: ${result.error.message}`)
  }
  return result.value
}

/** Browser-only dialog state for one Session. */
export class KnowledgeDialogController implements HostObservable<KnowledgeDialogState> {
  private state = EMPTY
  private readonly listeners = new Set<() => void>()
  private pending: AbortController | undefined
  private disposed = false

  constructor(
    private readonly remote: ClientContext['remote']['knowledgeBase'],
    private readonly sessionId: SessionId,
    private readonly bindingOf: () => KnowledgeBaseBinding | null,
  ) {}

  getSnapshot = (): KnowledgeDialogState => this.state

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /** Return the current untranslated diagnostic for a load or save failure. */
  get errorText(): string | null {
    return this.error
  }

  private error: string | null = null

  private publish(next: KnowledgeDialogState): void {
    if (this.disposed || Object.is(this.state, next)) return
    this.state = Object.freeze(next)
    for (const listener of this.listeners) listener()
  }

  private settleLoadFailure(pending: AbortController, error: unknown): void {
    if (this.pending !== pending || this.disposed || pending.signal.aborted) return
    this.error = failureText(error, 'knowledge-base/load-failed')
    this.publish({ ...this.state, loading: false, error: 'load' })
  }

  private releasePending(pending: AbortController): void {
    if (this.pending === pending) this.pending = undefined
  }

  /**
   * Open a fresh draft seeded from the committed binding.
   * @returns nothing.
   */
  open(): void {
    if (this.disposed) return
    this.error = null
    this.pending?.abort()
    const binding = this.bindingOf()
    this.publish({
      ...EMPTY,
      open: true,
      loading: true,
      selected: binding?.spaceIds ?? [],
      ifRevision: binding?.revision ?? null,
    })
    void this.load()
  }

  /**
   * Close the dialog unless a save is in flight.
   * @returns nothing.
   */
  dismiss(): void {
    if (this.state.saving) return
    this.pending?.abort()
    this.pending = undefined
    this.error = null
    this.publish(EMPTY)
  }

  /**
   * Change one Space selection while enforcing the configured cap.
   * @param spaceId - Space to add or remove.
   * @param selected - Whether the Space should be selected.
   * @param maxSpaces - Maximum selection count.
   * @returns nothing.
   */
  toggle(spaceId: string, selected: boolean, maxSpaces: number): void {
    if (!this.state.open || this.state.loading || this.state.saving) return
    const current = this.state.selected
    const next = selected
      ? current.includes(spaceId)
        ? current
        : [...current, spaceId]
      : current.filter(id => id !== spaceId)
    if (next.length > maxSpaces) {
      this.error = `knowledge-base/selection-limit:${maxSpaces}`
      this.publish({ ...this.state, error: 'save' })
      return
    }
    this.error = null
    this.publish({ ...this.state, selected: next, error: null })
  }

  /**
   * Select every accessible Space or clear an already complete selection.
   * @param maxSpaces - Maximum selection count.
   * @returns nothing.
   */
  selectAll(maxSpaces: number): void {
    const selectable = this.state.spaces.filter(space => space.kind === 'space')
    const selected = new Set(this.state.selected)
    const allSelected = selectable.every(space => selected.has(space.id))
    if (allSelected) {
      this.publish({ ...this.state, selected: [], error: null })
      return
    }
    bySelectionCap: {
      if (selectable.length > maxSpaces) break bySelectionCap
      this.error = null
      this.publish({
        ...this.state,
        selected: selectable.map(space => space.id),
        error: null,
      })
      return
    }
    this.error = `knowledge-base/selection-limit:${maxSpaces}`
    this.publish({ ...this.state, error: 'save' })
  }

  /**
   * Retry the accessible Space listing while retaining the draft.
   * @returns after the retry settles.
   */
  async retry(): Promise<void> {
    this.pending?.abort()
    this.publish({ ...this.state, loading: true, error: null })
    await this.load()
  }

  /**
   * Commit or clear the draft and close only after persistence succeeds.
   * @returns whether the binding was committed.
   */
  async confirm(): Promise<boolean> {
    if (!this.state.open || this.state.loading || this.state.saving) return false
    this.publish({ ...this.state, saving: true, error: null })
    this.error = null
    try {
      if (this.state.selected.length === 0) {
        remoteValue(await this.remote.clear({
          sessionId: this.sessionId,
          ifRevision: this.state.ifRevision,
        }))
      } else {
        remoteValue(await this.remote.bind({
          sessionId: this.sessionId,
          teamId: this.state.teamId,
          spaceIds: this.state.selected,
          ifRevision: this.state.ifRevision,
        }))
      }
      this.publish(EMPTY)
      return true
    } catch (error) {
      this.error = failureText(error, 'knowledge-base/save-failed')
      this.publish({ ...this.state, saving: false, error: 'save' })
      return false
    }
  }

  /**
   * Clear the committed binding at the exact observed revision.
   * @param ifRevision - Revision read from the current projection.
   * @returns after the Host persisted the empty binding.
   */
  clearCurrent(ifRevision: string): Promise<void> {
    return this.remote.clear({ sessionId: this.sessionId, ifRevision })
      .then(remoteValue)
  }

  private async load(): Promise<void> {
    const pending = new AbortController()
    this.pending = pending
    try {
      const teamsResult = typeof this.remote.teams === 'function'
        ? remoteValue(await this.remote.teams(pending.signal))
        : {
          teams: [{ teamId: 'default', name: 'Default', status: 'active' as const }],
          invitations: [],
        }
      if (this.pending !== pending) return
      const availableTeams = new Set(teamsResult.teams.map(team => team.teamId))
      const preferred = this.bindingOf()?.teamId
      const teamId = preferred !== undefined && availableTeams.has(preferred)
        ? preferred
        : teamsResult.teams[0]?.teamId ?? ''
      if (teamId.length === 0) {
        this.publish({
          ...this.state,
          loading: false,
          teams: teamsResult.teams,
          teamId: '',
          spaces: [],
          selected: [],
          error: null,
        })
        return
      }
      const result = remoteValue(await this.remote.spaces(
        { sessionId: this.sessionId, teamId },
        pending.signal,
      ))
      if (this.pending !== pending) return
      const binding = this.bindingOf()
      const keepSelection = binding?.teamId === teamId
      const available = new Set(
        result.spaces.filter(space => space.kind === 'space').map(space => space.id),
      )
      this.publish({
        ...this.state,
        loading: false,
        teams: teamsResult.teams,
        teamId,
        spaces: result.spaces,
        selected: keepSelection ? this.state.selected.filter(id => available.has(id)) : [],
        error: null,
      })
    } catch (error) {
      this.settleLoadFailure(pending, error)
    } finally {
      this.releasePending(pending)
    }
  }

  /**
   * Switch the picker to another team and reload its Spaces.
   * @param teamId - active team selected by the user.
   * @returns after the team catalog settles.
   */
  async selectTeam(teamId: string): Promise<void> {
    if (this.state.loading || this.state.saving || this.state.teamId === teamId) return
    this.pending?.abort()
    this.publish({
      ...this.state,
      loading: true,
      teamId,
      spaces: [],
      selected: [],
      error: null,
    })
    const pending = new AbortController()
    this.pending = pending
    try {
      const result = remoteValue(await this.remote.spaces(
        { sessionId: this.sessionId, teamId },
        pending.signal,
      ))
      if (this.pending !== pending || this.disposed) return
      this.publish({
        ...this.state,
        loading: false,
        spaces: result.spaces,
        selected: [],
        error: null,
      })
    } catch (error) {
      this.settleLoadFailure(pending, error)
    } finally {
      this.releasePending(pending)
    }
  }

  /**
   * Release subscriptions and abort an in-flight listing.
   * @returns nothing.
   */
  dispose(): void {
    this.disposed = true
    this.pending?.abort()
    this.listeners.clear()
  }
}

/** Browser state for the embedded knowledge management workspace. */
export interface KnowledgePanelState {
  readonly url: string
  readonly configured: boolean
  readonly maxSpaces: number
  readonly loading: boolean
  readonly error: 'load' | 'account' | 'dependency' | null
}

/** Browser controller for the management iframe URL. */
export class KnowledgePanelController implements HostObservable<KnowledgePanelState> {
  private state: KnowledgePanelState = Object.freeze({
    url: '',
    configured: false,
    maxSpaces: 20,
    loading: true,
    error: null,
  })
  private readonly listeners = new Set<() => void>()
  private disposed = false

  constructor(private readonly remote: ClientContext['remote']['knowledgeBase']) {}

  getSnapshot = (): KnowledgePanelState => this.state
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  private publish(next: KnowledgePanelState): void {
    if (this.disposed) return
    this.state = Object.freeze(next)
    for (const listener of this.listeners) listener()
  }

  /**
   * Reload safe management settings from the Host.
   * @returns after the refresh settles.
   */
  async refresh(): Promise<void> {
    this.publish({ ...this.state, loading: true, error: null })
    try {
      const info = remoteValue(await this.remote.info())
      if (!info.configured) {
        this.publish({
          url: '',
          configured: false,
          maxSpaces: info.maxSpaces,
          loading: false,
          error: null,
        })
        return
      }
      const teams = remoteValue(await this.remote.teams(new AbortController().signal))
      const teamId = teams.teams[0]?.teamId
      const launch = teamId === undefined
        ? { url: info.uiUrl }
        : remoteValue(
          await this.remote.open({
            target: 'knowledge',
            teamId,
            parentOrigin: globalThis.location.origin,
          }),
        )
      this.publish({
        url: launch.url,
        configured: info.configured,
        maxSpaces: info.maxSpaces,
        loading: false,
        error: null,
      })
    } catch (error) {
      this.publish({
        ...this.state,
        loading: false,
        error:
          error instanceof Error && error.message.includes('KNOWLEDGE_BASE_ACCOUNT_REQUIRED')
            ? 'account'
            : error instanceof Error &&
                error.message.includes('knowledge-base/dependency-unavailable')
              ? 'dependency'
              : 'load',
      })
    }
  }

  /**
   * Release panel listeners.
   * @returns nothing.
   */
  dispose(): void {
    this.disposed = true
    this.listeners.clear()
  }
}
