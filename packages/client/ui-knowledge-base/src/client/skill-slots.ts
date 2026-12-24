import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { InputState } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { ProductSkillDialogState } from './skill-controller.ts'

export interface ProductSkillDialogInjected {
  readonly hooks: { readonly dialog: HostObservable<ProductSkillDialogState> }
  readonly dismiss: () => void
  readonly choose: (name: string) => void
  readonly retry: () => Promise<void>
  readonly errorDetail: () => string | null
}

export interface ProductSkillButtonInjected {
  readonly hooks: {
    readonly dialog: HostObservable<ProductSkillDialogState>
    readonly input: HostObservable<InputState>
  }
  readonly toggle: () => void
}
