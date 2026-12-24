import { useEffect, useRef } from 'react'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { InjectFace } from '@deepseek-ai/dsh-client-ui-slots/client'
import {
  Button,
  IconCloseOutlineRegular,
  IconSkillOutlineRegular,
  IconWarningOutlineRegular,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { ProductSkillDialogInjected } from './skill-slots.ts'
import css from './SkillDialog.module.css'

export type ProductSkillDialogProps =
  & PropsRuntime<'conversation.input.overlay'>
  & InjectFace<ProductSkillDialogInjected>
  & PropsLocale<'productSkills'>

/** Composer-anchored picker over the Session's unified skill catalog. */
export function ProductSkillDialog({
  useDialog,
  dismiss,
  choose,
  retry,
  errorDetail,
  t,
}: ProductSkillDialogProps) {
  const state = useDialog(value => value)
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!state.open) return
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target
      if (!(target instanceof Element) || panelRef.current?.contains(target)) return
      if (target.closest('[data-product-skill-trigger]') !== null) return
      dismiss()
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') dismiss()
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [dismiss, state.open])

  if (!state.open) return null

  const move = (direction: 1 | -1): void => {
    const options = [
      ...(panelRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? []),
    ]
    if (options.length === 0) return
    const current = options.indexOf(document.activeElement as HTMLButtonElement)
    const next = current < 0
      ? direction === 1 ? 0 : options.length - 1
      : (current + direction + options.length) % options.length
    options[next]?.focus()
  }

  return (
    <div
      ref={panelRef}
      className={css.popover}
      role="dialog"
      aria-modal="false"
      aria-label={t('summary', { count: state.skills.length })}
      onKeyDown={(event) => {
        if (event.key === 'ArrowDown') {
          event.preventDefault()
          move(1)
        } else if (event.key === 'ArrowUp') {
          event.preventDefault()
          move(-1)
        }
      }}
    >
      <header className={css.header}>
        <strong>{t('summary', { count: state.skills.length })}</strong>
        <button className={css.iconButton} type="button" aria-label={t('close')} onClick={dismiss}>
          <IconCloseOutlineRegular size={14} />
        </button>
      </header>
      <div className={css.content}>
        {state.loading
          ? <div className={css.state} role="status">{t('loading')}</div>
          : state.error === 'load'
            ? (
              <div className={css.state} role="alert">
                <IconWarningOutlineRegular size={18} />
                <strong>{t('loadFailed')}</strong>
                {errorDetail() !== null && <span>{errorDetail()}</span>}
                <Button size="sm" onClick={() => { void retry() }}>{t('retry')}</Button>
              </div>
            )
            : state.skills.length === 0
              ? (
                <div className={css.state}>
                  <strong>{t('empty')}</strong>
                  <span>{t('emptyHint')}</span>
                </div>
              )
              : (
                <div className={css.list} role="listbox" aria-label={t('dialogTitle')}>
                  {state.skills.map((skill) => {
                    return (
                      <button
                        key={skill.name}
                        type="button"
                        role="option"
                        aria-selected="false"
                        className={css.option}
                        onClick={() => { choose(skill.name) }}
                      >
                        <span className={css.icon}><IconSkillOutlineRegular size={16} /></span>
                        <span className={css.copy}>
                          <strong>/{skill.name}</strong>
                          <span>{skill.description}</span>
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}
      </div>
    </div>
  )
}
