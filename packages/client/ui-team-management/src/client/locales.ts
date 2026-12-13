export const zh = {
  'panel.title': '团队管理',
  'panel.iframeTitle': '团队管理工作台',
  'panel.loading': '正在加载团队管理工作台…',
  'panel.dependencyUnavailable': '知识库服务依赖未就绪，请启动 PostgreSQL、Redis、MongoDB 和 MinIO 后重试',
  'panel.failed': '团队管理工作台加载失败',
  'panel.accountRequired': '请先登录 DeepSeek 账号再使用团队管理',
  'panel.noTeam': '当前账号没有团队或待处理邀请',
  'panel.retry': '重新加载',
} as const

export type TeamManagementKey = keyof typeof zh
type Dictionary = Readonly<Record<TeamManagementKey, string>>

export const en: Dictionary = {
  'panel.title': 'Team management',
  'panel.iframeTitle': 'Team management workspace',
  'panel.loading': 'Loading the team management workspace…',
  'panel.dependencyUnavailable': 'Knowledge service dependencies are unavailable. Start PostgreSQL, Redis, MongoDB, and MinIO, then retry.',
  'panel.failed': 'The team management workspace failed to load',
  'panel.accountRequired': 'Sign in with a DeepSeek account to manage teams',
  'panel.noTeam': 'This account has no team or pending invitation',
  'panel.retry': 'Reload',
}

export const ja: Dictionary = en
export const es: Dictionary = en
export const fr: Dictionary = en
export const de: Dictionary = en
export const ru: Dictionary = en
export const pt: Dictionary = en
