import { useState } from 'react'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { InjectFace } from '@deepseek-ai/dsh-client-ui-slots/client'
import {
  Button,
  IconCloseOutlineRegular,
  IconDatabaseOutlineRegular,
  IconWarningOutlineRegular,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { KnowledgeDockInjected } from './slots.ts'
import css from './KnowledgeDock.module.css'

export type KnowledgeDockProps =
  & PropsRuntime<'conversation.input.dock'>
  & InjectFace<KnowledgeDockInjected>
  & PropsLocale<'knowledgeBase'>

/**
 * Render the current Session binding above the composer.
 * @param props - current binding hook, actions, and localized copy.
 * @returns the compact bound-knowledge strip, or null while unbound.
 */
export function KnowledgeDock({ useBinding, open, clear, t }: KnowledgeDockProps) {
  const binding = useBinding(value => value)
  const [clearing, setClearing] = useState(false)
  const [clearError, setClearError] = useState(false)
  if (binding === null || binding.spaceIds.length === 0) return null
  const clearBinding = async (): Promise<void> => {
    setClearing(true)
    setClearError(false)
    try {
      await clear(binding.revision)
    } catch {
      setClearError(true)
    } finally {
      setClearing(false)
    }
  }
  return (
    <>
      <div className={css.dock} data-knowledge-binding aria-busy={clearing}>
        <button type="button" className={css.summary} onClick={open} title={t('dock.manage')}>
          <IconDatabaseOutlineRegular size={14} />
          <span>{t('dock.label', { count: binding.spaceIds.length })}</span>
        </button>
        <Button
          size="sm"
          variant="toolbar"
          className={css.clear}
          disabled={clearing}
          aria-label={t('dock.clear')}
          title={t('dock.clear')}
          icon={<IconCloseOutlineRegular size={14} />}
          onClick={() => { void clearBinding() }}
        />
      </div>
      {clearError && (
        <div className={css.error} role="alert">
          <IconWarningOutlineRegular size={14} />
          <span>{t('dock.clearFailed')}</span>
        </div>
      )}
    </>
  )
}
