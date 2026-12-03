import { useMemo, useState, type CSSProperties } from 'react'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { InjectFace } from '@deepseek-ai/dsh-client-ui-slots/client'
import {
  Button,
  Checkbox,
  IconCloseOutlineRegular,
  IconWarningOutlineRegular,
  Modal,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { KnowledgeDialogInjected } from './slots.ts'
import { arrangeKnowledgeSpaces } from './tree.ts'
import css from './KnowledgeDialog.module.css'

export type KnowledgeDialogProps =
  & PropsRuntime<'conversation.input.overlay'>
  & InjectFace<KnowledgeDialogInjected>
  & PropsLocale<'knowledgeBase'>

/**
 * Render the Session-scoped multi-select knowledge dialog.
 * @param props - dialog source, actions, and localized copy.
 * @returns the modal and its loading, empty, and error states.
 */
export function KnowledgeDialog({
  useDialog, dismiss, toggle, selectAll, confirm, retry, maxSpaces, errorText, t,
}: KnowledgeDialogProps) {
  const state = useDialog(value => value)
  const [query, setQuery] = useState('')
  const filtered = useMemo(
    () => arrangeKnowledgeSpaces(state.spaces, query),
    [query, state.spaces],
  )
  const selectedSet = new Set(state.selected)
  const byId = new Map(state.spaces.map(space => [space.id, space]))
  const selected = state.selected.flatMap((id) => {
    const space = byId.get(id)
    return space === undefined ? [] : [space]
  })
  const selectable = state.spaces.filter(space => space.kind === 'space')
  const allSelected = selectable.length > 0 && selectable.every(space => selectedSet.has(space.id))
  const failure = errorText()

  return (
    <Modal
      open={state.open}
      title={t('dialog.title')}
      closeLabel={t('close')}
      description={t('dialog.description')}
      onClose={dismiss}
      className={css.dialog as string}
      contentClassName={css.dialogContent as string}
      footer={(
        <div className={css.footer}>
          <span className={css.count}>{t('dialog.selected', { count: selected.length })}</span>
          <div className={css.actions}>
            <Button disabled={state.saving} onClick={dismiss}>{t('dialog.cancel')}</Button>
            <Button
              variant="primary"
              disabled={state.loading || state.saving}
              onClick={() => { void confirm() }}
            >
              {state.saving ? t('dialog.saving') : t('dialog.confirm')}
            </Button>
          </div>
        </div>
      )}
    >
      <div className={css.body}>
        <section className={css.catalog} aria-label={t('panel.title')}>
          <input
            className={css.search}
            type="search"
            value={query}
            placeholder={t('dialog.search')}
            aria-label={t('dialog.search')}
            data-modal-autofocus
            onChange={(event) => { setQuery(event.target.value) }}
          />
          <div className={css.rootLabel}>{t('dialog.root')}</div>
          {state.loading
            ? <div className={css.status}>{t('panel.loading')}</div>
            : state.error === 'load'
              ? (
                <div className={css.errorState} role="alert">
                  <IconWarningOutlineRegular size={18} />
                  <strong>{t('dialog.loadFailed')}</strong>
                  {failure && <span className={css.errorDetail}>{failure}</span>}
                  <Button size="sm" onClick={() => { void retry() }}>{t('dialog.retry')}</Button>
                </div>
              )
              : filtered.length === 0
                ? (
                  <div className={css.empty}>
                    <strong>{state.spaces.length === 0 ? t('dialog.empty') : t('dialog.noResults')}</strong>
                    {state.spaces.length === 0 && <span>{t('dialog.emptyHint')}</span>}
                  </div>
                )
                : (
                  <ul className={css.list}>
                    {filtered.map(node => (
                      <li
                        key={node.space.id}
                        className={node.space.kind === 'folder' ? css.folder : css.space}
                        style={{ '--knowledge-indent': `${node.depth * 16}px` } as CSSProperties}
                      >
                        {node.space.kind === 'space'
                          ? (
                            <Checkbox
                              checked={selectedSet.has(node.space.id)}
                              disabled={state.saving}
                              label={node.space.name}
                              onChange={(next) => { toggle(node.space.id, next, maxSpaces) }}
                            />
                          )
                          : <span className={css.folderName}>{node.space.name}</span>}
                        <span className={css.detail}>
                          <span>{node.path.length === 0 ? t('dialog.root') : node.path.join(' / ')}</span>
                          {node.space.kind === 'space' && (
                            <span>{node.space.embeddingModel ?? node.space.description}</span>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
          <div className={css.catalogFooter}>
            <Button
              size="sm"
              disabled={state.loading || state.saving || selectable.length === 0}
              onClick={() => { selectAll(maxSpaces) }}
            >
              {allSelected ? t('dialog.clearAll') : t('dialog.selectAll')}
            </Button>
          </div>
        </section>
        <section className={css.selection} aria-label={t('dialog.selected', { count: selected.length })}>
          <div className={css.selectionTitle}>{t('dialog.selected', { count: selected.length })}</div>
          {selected.length === 0
            ? (
              <div className={css.emptySelection}>
                <strong>{t('dialog.noSelection')}</strong>
                <span>{t('dialog.noSelectionHint')}</span>
              </div>
            )
            : (
              <ul className={css.selectedList}>
                {selected.map(space => (
                  <li key={space.id}>
                    <span>{space.name}</span>
                    <button
                      type="button"
                      disabled={state.saving}
                      aria-label={`${t('dock.clear')} ${space.name}`}
                      onClick={() => { toggle(space.id, false, maxSpaces) }}
                    >
                      <IconCloseOutlineRegular size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          {state.error === 'save' && (
            <div className={css.inlineError} role="alert">
              <IconWarningOutlineRegular size={16} />
              <span>{t('dialog.saveFailed')}</span>
              {failure && <span className={css.errorDetail}>{failure}</span>}
            </div>
          )}
          {state.selected.length >= maxSpaces && (
            <div className={css.limit}>{t('dialog.limit', { count: maxSpaces })}</div>
          )}
        </section>
      </div>
    </Modal>
  )
}
