import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { KnowledgeBaseBinding, KnowledgeSpaceSummary } from '@deepseek-ai/dsh-knowledge-base/types'
import type {
  KnowledgeDialogState,
  KnowledgePanelState,
} from './controller.ts'

/** Actions and observable state injected into the knowledge picker overlay. */
export interface KnowledgeDialogInjected {
  readonly hooks: { readonly dialog: HostObservable<KnowledgeDialogState> }
  readonly open: () => void
  readonly dismiss: () => void
  readonly toggle: (spaceId: string, selected: boolean, maxSpaces: number) => void
  readonly selectTeam: (teamId: string) => Promise<void>
  readonly selectAll: (maxSpaces: number) => void
  readonly confirm: () => Promise<boolean>
  readonly retry: () => Promise<void>
  readonly maxSpaces: number
  readonly errorText: () => string | null
  readonly spaces: readonly KnowledgeSpaceSummary[]
}

/** Knowledge count and picker action injected into the Session panel. */
export interface KnowledgeSessionSectionInjected {
  readonly hooks: { readonly binding: HostObservable<KnowledgeBaseBinding | null> }
  readonly open: () => void
}

/** Actions and panel state injected into the embedded management page. */
export interface KnowledgePanelInjected {
  readonly hooks: { readonly panel: HostObservable<KnowledgePanelState> }
  readonly refresh: () => Promise<void>
}
