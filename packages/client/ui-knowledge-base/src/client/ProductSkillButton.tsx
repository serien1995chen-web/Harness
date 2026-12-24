import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { InjectFace } from '@deepseek-ai/dsh-client-ui-slots/client'
import { IconSkillOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { ProductSkillButtonInjected } from './skill-slots.ts'
import css from './ProductSkillButton.module.css'

export type ProductSkillButtonProps =
  & PropsRuntime<'conversation.input.left'>
  & InjectFace<ProductSkillButtonInjected>
  & PropsLocale<'productSkills'>

/** Direct composer control that opens the personal skill picker. */
export function ProductSkillButton({
  useDialog,
  useInput,
  toggle,
  t,
}: ProductSkillButtonProps) {
  const open = useDialog(value => value.open)
  const count = useInput(value => value.occurrences.filter(item => item.source === 'skill').length)
  return (
    <button
      type="button"
      className={css.button}
      aria-label={t('commandLabel')}
      aria-haspopup="dialog"
      aria-expanded={open}
      data-product-skill-trigger
      onMouseDown={(event) => { event.preventDefault() }}
      onClick={toggle}
    >
      <IconSkillOutlineRegular size={16} />
      <span>{t('commandLabel')}</span>
      {count > 0 && <span className={css.count}>{count}</span>}
    </button>
  )
}
