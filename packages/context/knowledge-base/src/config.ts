import z from '@deepseek-ai/schemastery'

/** Knowledge-base integration settings. */
export interface Config {
  /** Knowledge API origin, without a trailing slash. */
  baseUrl: string
  /** Browser URL for the knowledge management application. */
  uiUrl: string
  /** Browser URL opened by the team-management sidebar entry. */
  teamUiUrl: string
  /** Workspace sent as X-Workspace-Id. */
  workspaceId: string
  /** Credential reference resolved for every request. */
  apiKeyEnv: string
  /** Shared secret used only by the Host to sign the current account identity. */
  bridgeSecretEnv: string
  /** Maximum fragments injected into one model step. */
  maxFragments: number
  /** Retrieval token budget. */
  tokenBudget: number
  /** Maximum selected knowledge Spaces per Session. */
  maxSpaces: number
  /** End-to-end HTTP timeout in milliseconds. */
  requestTimeoutMs: number
}

/** Cordis validation and defaults for the integration. */
export const Config: z<Config> = z.object({
  baseUrl: z.string().default('http://127.0.0.1:3010'),
  uiUrl: z.string().default('http://127.0.0.1:3010/dataset/list'),
  teamUiUrl: z.string().default('http://127.0.0.1:3010/team'),
  workspaceId: z.string().default('ws_compose_local'),
  apiKeyEnv: z.string().role('credential-ref').default('KB_INTEGRATION_API_KEY'),
  bridgeSecretEnv: z.string().role('credential-ref').default('KB_DSH_BRIDGE_SECRET'),
  maxFragments: z.number().step(1).min(1).max(20).default(8),
  tokenBudget: z.number().step(1).min(100).max(20_000).default(4_000),
  maxSpaces: z.number().step(1).min(1).max(20).default(20),
  requestTimeoutMs: z.number().step(1).min(1).default(60_000),
})
