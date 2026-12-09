import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { InjectFace } from '@deepseek-ai/dsh-client-ui-slots/client'
import { IconDatabaseOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { KnowledgeSessionSectionInjected } from './slots.ts'

export type KnowledgeSessionSectionProps =
  & PropsRuntime<'conversation.session.panel.section'>
  & InjectFace<KnowledgeSessionSectionInjected>
  & PropsLocale<'knowledgeBase'>

/**
 * Render the current Session's knowledge count in the Session panel.
 * @param props - binding, open action, panel presentation, and localized copy.
 * @returns the whole-row selection control.
 */
export function KnowledgeSessionSection({
  useBinding,
  open,
  presentation,
  dismissOverlay,
  t,
}: KnowledgeSessionSectionProps) {
  const binding = useBinding(value => value)
  const count = binding?.spaceIds.length ?? 0
  const show = (): void => {
    if (presentation === 'overlay') dismissOverlay()
    open()
  }
  return (
    <div data-session-panel-row data-knowledge-panel-count={count}>
      <button type="button" data-row-part="body" aria-label={t('selection.manage')} onClick={show}>
        <span data-row-part="icon" aria-hidden="true"><IconDatabaseOutlineRegular size={16} /></span>
        <span data-row-part="content">{t('selection.label', { count })}</span>
      </button>
    </div>
  )
}
