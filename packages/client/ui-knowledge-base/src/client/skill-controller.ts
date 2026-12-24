import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-knowledge-base/remote'
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SkillEntry } from '@deepseek-ai/dsh-api-remotes/client'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { SessionId } from '@deepseek-ai/dsh-session/types'

export interface ProductSkillDialogState {
  readonly open: boolean
  readonly loading: boolean
  readonly skills: readonly SkillEntry[]
  readonly error: 'load' | null
}

const EMPTY: ProductSkillDialogState = Object.freeze({
  open: false,
  loading: false,
  skills: [],
  error: null,
})

function remoteValue<T>(result: RemoteResult<T>): T {
  if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`)
  return result.value
}

/** Browser state for the Session's unified human-invocable skill catalog. */
export class ProductSkillDialogController implements HostObservable<ProductSkillDialogState> {
  private state = EMPTY
  private readonly listeners = new Set<() => void>()
  private disposed = false
  private errorText: string | null = null

  constructor(
    private readonly platform: ClientContext['remote']['knowledgeBase'],
    private readonly skills: ClientContext['remote']['skills'],
    private readonly sessionId: SessionId,
  ) {}

  getSnapshot = (): ProductSkillDialogState => this.state

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  get errorDetail(): string | null {
    return this.errorText
  }

  private publish(next: ProductSkillDialogState): void {
    if (this.disposed) return
    this.state = Object.freeze(next)
    for (const listener of this.listeners) listener()
  }

  open(): void {
    if (this.disposed) return
    this.publish({ ...EMPTY, open: true, loading: true })
    void this.load()
  }

  dismiss(): void {
    if (this.state.open) this.publish({ ...this.state, open: false })
  }

  async retry(): Promise<void> {
    this.publish({ ...this.state, loading: true, error: null })
    await this.load()
  }

  private async load(): Promise<void> {
    try {
      // Refresh the Host provider first. Native skills remain usable when the
      // optional platform workspace is unavailable.
      await this.platform.productSkills({ sessionId: this.sessionId })
      const result = remoteValue(await this.skills.list({ sessionId: this.sessionId }))
      this.errorText = null
      this.publish({
        ...this.state,
        loading: false,
        error: null,
        skills: result.skills,
      })
    } catch (error) {
      this.errorText = error instanceof Error ? error.message : String(error)
      this.publish({ ...this.state, loading: false, error: 'load' })
    }
  }

  dispose(): void {
    this.disposed = true
    this.listeners.clear()
  }
}
