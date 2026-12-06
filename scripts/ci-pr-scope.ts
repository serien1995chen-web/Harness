/** Select the optional focused lanes for a pull request's core verification job. */

import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { renderChangeScope } from './change-scope.ts'

/** Optional lanes selected in addition to the always-on core verification. */
export interface CiPrScope {
  docs: boolean
  docsOnly: boolean
  knowledge: boolean
  web: boolean
}

const DOC_PREFIXES = ['docs/', '.agents/notes/', '.agents/skills/']
const KNOWLEDGE_PREFIXES = [
  'packages/context/knowledge-base/',
  'packages/client/ui-knowledge-base/',
]
const KNOWLEDGE_FILES = new Set(['apps/web/tests/knowledge-base.e2e.ts'])
const WEB_PREFIXES = ['apps/web/', 'packages/client/', 'snapshots/web/']

function hasPath(path: string, prefixes: readonly string[], files?: ReadonlySet<string>): boolean {
  return files?.has(path) === true || prefixes.some(prefix => path.startsWith(prefix))
}

/**
 * Select the optional focused lanes for one pull request.
 * @param paths - Repository-relative paths changed by the pull request.
 * @returns Focused lane switches consumed by the PR workflow.
 */
export function classifyCiPrScope(paths: readonly string[]): CiPrScope {
  const normalized = [...new Set(paths.map(path => path.replaceAll('\\', '/')))]
  const docs = normalized.some(path => hasPath(path, DOC_PREFIXES) || /\.(md|mdx)$/u.test(path))
  const docsOnly = normalized.length > 0
    && normalized.every(path => hasPath(path, DOC_PREFIXES) || /\.(md|mdx)$/u.test(path))
  const knowledge = normalized.some(path => hasPath(path, KNOWLEDGE_PREFIXES, KNOWLEDGE_FILES))
  const web = normalized.some(path => hasPath(path, WEB_PREFIXES))
  return { docs, docsOnly, knowledge, web }
}

/**
 * Write GitHub Actions step outputs for one scope.
 * @param scope - Selected focused lanes.
 * @returns Newline-terminated `key=value` records.
 */
export function renderGithubOutput(scope: CiPrScope): string {
  return `${Object.entries(scope).map(([key, value]) => `${key}=${String(value)}`).join('\n')}\n`
}

const entryPath = process.argv[1]
if (entryPath !== undefined && fileURLToPath(import.meta.url) === entryPath) {
  try {
    const { values } = parseArgs({
      args: process.argv.slice(2),
      allowPositionals: false,
      options: {
        base: { type: 'string' },
        head: { type: 'string', default: 'HEAD' },
        'github-output': { type: 'boolean', default: false },
      },
      strict: true,
    })
    if (values.base === undefined) throw new Error('missing required --base <ref>')
    const report = JSON.parse(renderChangeScope(['--base', values.base, '--head', values.head], process.cwd())) as {
      paths: Record<string, string[]>
    }
    const scope = classifyCiPrScope(Object.values(report.paths).flat())
    process.stdout.write(values['github-output'] ? renderGithubOutput(scope) : `${JSON.stringify(scope, null, 2)}\n`)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    process.stderr.write(`ci-pr-scope: ${message}\n`)
    process.exitCode = 1
  }
}
