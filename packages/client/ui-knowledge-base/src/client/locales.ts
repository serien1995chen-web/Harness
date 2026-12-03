/** Typed locale dictionary for the knowledge-base surface. */
/** Chinese dictionary for the complete knowledge-base Client surface. */
export const zh = {
  'menu.label': '知识库',
  'menu.description': '为当前会话选择一个或多个知识库',
  'dialog.title': '选择知识库',
  'dialog.description': '选择只对当前会话生效，切换对话后需要重新选择。',
  'dialog.search': '搜索知识库',
  'dialog.root': '根目录',
  'dialog.selected': '已选择：{count} 个知识库',
  'dialog.selectAll': '全选',
  'dialog.clearAll': '清空选择',
  'dialog.cancel': '取消',
  'dialog.confirm': '确认',
  'dialog.saving': '保存中…',
  'dialog.noSelection': '未选择知识库',
  'dialog.noSelectionHint': '在左侧勾选知识库后，它们会出现在这里。',
  'dialog.empty': '没有可访问的知识库',
  'dialog.emptyHint': '请先在知识库管理端创建知识库，或检查集成 API Key 的空间权限。',
  'dialog.noResults': '没有匹配的知识库',
  'dialog.loadFailed': '知识库列表加载失败',
  'dialog.saveFailed': '知识库选择保存失败',
  'dialog.retry': '重试',
  'dialog.limit': '最多可选择 {count} 个知识库',
  'dock.label': '已选 {count} 个知识库',
  'dock.manage': '管理知识库',
  'dock.clear': '清空知识库',
  'dock.clearFailed': '无法清空知识库选择，请重试。',
  'panel.title': '知识库',
  'panel.iframeTitle': '知识库管理工作台',
  'panel.loading': '正在加载知识库管理工作台…',
  'panel.failed': '知识库管理工作台加载失败',
  'panel.notConfigured': 'Harness 尚未配置知识库集成 API Key',
  'panel.retry': '重新加载',
  'panel.openExternal': '在新窗口打开',
  'close': '关闭',
} as const

/** Translation keys owned by the knowledge-base Client namespace. */
export type KnowledgeBaseKey = keyof typeof zh
type Dictionary = Readonly<Record<KnowledgeBaseKey, string>>

/** English dictionary for the complete knowledge-base Client surface. */
export const en: Dictionary = {
  'menu.label': 'Knowledge',
  'menu.description': 'Select one or more knowledge bases for this chat',
  'dialog.title': 'Select knowledge',
  'dialog.description': 'This selection applies only to the current chat. New chats start unbound.',
  'dialog.search': 'Search knowledge',
  'dialog.root': 'Root',
  'dialog.selected': '{count} knowledge bases selected',
  'dialog.selectAll': 'Select all',
  'dialog.clearAll': 'Clear',
  'dialog.cancel': 'Cancel',
  'dialog.confirm': 'Confirm',
  'dialog.saving': 'Saving…',
  'dialog.noSelection': 'No knowledge selected',
  'dialog.noSelectionHint': 'Choose knowledge bases on the left to add them here.',
  'dialog.empty': 'No accessible knowledge bases',
  'dialog.emptyHint': 'Create a knowledge base or review the integration API key scope.',
  'dialog.noResults': 'No matching knowledge bases',
  'dialog.loadFailed': 'Could not load knowledge bases',
  'dialog.saveFailed': 'Could not save knowledge selection',
  'dialog.retry': 'Retry',
  'dialog.limit': 'Select at most {count} knowledge bases',
  'dock.label': '{count} knowledge bases selected',
  'dock.manage': 'Manage knowledge selection',
  'dock.clear': 'Clear knowledge selection',
  'dock.clearFailed': 'Could not clear the knowledge selection. Try again.',
  'panel.title': 'Knowledge',
  'panel.iframeTitle': 'Knowledge management workspace',
  'panel.loading': 'Loading the knowledge management workspace…',
  'panel.failed': 'The knowledge management workspace failed to load',
  'panel.notConfigured': 'The Harness knowledge integration API key is not configured',
  'panel.retry': 'Reload',
  'panel.openExternal': 'Open in new window',
  close: 'Close',
}

/** Japanese dictionary with English fallback copy. */
export const ja: Dictionary = en
/** Spanish dictionary with English fallback copy. */
export const es: Dictionary = en
/** French dictionary with English fallback copy. */
export const fr: Dictionary = en
/** German dictionary with English fallback copy. */
export const de: Dictionary = en
/** Russian dictionary with English fallback copy. */
export const ru: Dictionary = en
/** Portuguese dictionary with English fallback copy. */
export const pt: Dictionary = en
