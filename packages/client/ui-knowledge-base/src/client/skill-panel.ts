import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'

export interface ProductSkillPanelState {
  readonly url: string
  readonly origin: string
  readonly configured: boolean
  readonly loading: boolean
  readonly error: boolean
}

function value<T>(result: RemoteResult<T>): T {
  if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`)
  return result.value
}

/** Browser controller for the authenticated embedded skill workspace. */
export class ProductSkillPanelController implements HostObservable<ProductSkillPanelState> {
  private state: ProductSkillPanelState = Object.freeze({
    url: '',
    origin: '',
    configured: false,
    loading: true,
    error: false,
  })
  private readonly listeners = new Set<() => void>()

  constructor(private readonly remote: ClientContext['remote']['knowledgeBase']) {}

  getSnapshot = (): ProductSkillPanelState => this.state

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  private publish(next: ProductSkillPanelState): void {
    this.state = Object.freeze(next)
    for (const listener of this.listeners) listener()
  }

  async refresh(): Promise<void> {
    this.publish({ ...this.state, loading: true, error: false })
    try {
      const info = value(await this.remote.info())
      const teams = value(await this.remote.teams(new AbortController().signal))
      const teamId = teams.teams[0]?.teamId
      if (!info.configured || teamId === undefined) {
        this.publish({ ...this.state, url: '', origin: '', configured: info.configured, loading: false })
        return
      }
      const launch = value(await this.remote.open({
        target: 'skills',
        teamId,
        parentOrigin: globalThis.location.origin,
      }))
      this.publish({
        url: launch.url,
        origin: new URL(info.skillUiUrl).origin,
        configured: true,
        loading: false,
        error: false,
      })
    } catch {
      this.publish({ ...this.state, loading: false, error: true })
    }
  }
}
