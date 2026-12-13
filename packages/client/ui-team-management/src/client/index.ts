import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-knowledge-base/remote'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-theme/client'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import { TeamManagementIcon, TeamManagementPanel } from './TeamManagementPanel.tsx'
import { de, en, es, fr, ja, pt, ru, zh, type TeamManagementKey } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    teamManagement: TeamManagementKey
  }
}

const NS = 'teamManagement'
const PANEL_ID = 'team-management' as MainPanelId

function remoteValue<T>(result: RemoteResult<T>): T {
  if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`)
  return result.value
}

export const inject = [
  'slots',
  'remote',
  'remote.knowledgeBase',
  'locale',
  'layout',
  'theme',
]

function registerTeamManagementDictionaries(ctx: ClientContext): void {
  const dictionaries = { zh, en, ja, es, fr, de, ru, pt }
  ctx.effect(
    () => ctx.locale.register(NS, dictionaries),
    'team-management: dictionaries',
  )
}

/** Register the embedded team-management panel below Knowledge. */
export function apply(ctx: ClientContext): void {
  const t = ctx.locale.bind(NS)
  registerTeamManagementDictionaries(ctx)

  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: PANEL_ID,
    locale: NS,
    inject: () => ({
      getUrl: async (requestedTeamId?: string) => {
        const teams = remoteValue(await ctx.remote.knowledgeBase.teams(new AbortController().signal))
        const requested = requestedTeamId === undefined
          ? undefined
          : teams.teams.find(team => team.teamId === requestedTeamId)
        if (requestedTeamId !== undefined && requested === undefined) {
          throw new Error('KNOWLEDGE_BASE_TEAM_REQUIRED: team is not available')
        }
        const invitation = requestedTeamId === undefined
          ? teams.invitations[0]
          : undefined
        const teamId = requested?.teamId ?? invitation?.teamId ?? teams.teams[0]?.teamId
        if (teamId === undefined) {
          throw new Error('KNOWLEDGE_BASE_TEAM_REQUIRED: no team or invitation')
        }
        return remoteValue(await ctx.remote.knowledgeBase.open({
          target: 'team',
          teamId,
          parentOrigin: globalThis.location.origin,
          ...(invitation?.invitationId === undefined
            ? {}
            : { invitationId: invitation.invitationId }),
        })).url
      },
    }),
  }, TeamManagementPanel))

  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: PANEL_ID,
    order: 16,
    locale: NS,
    label: () => t('panel.title'),
  }, TeamManagementIcon))
}
