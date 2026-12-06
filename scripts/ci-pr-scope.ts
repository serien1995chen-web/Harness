/** Classify a pull request's changed paths into CI validation lanes. */

import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { renderChangeScope } from './change-scope.ts'

/** Validation lanes selected for one pull request. */
export interface CiPrScope {
  docs: boolean
  docsOnly: boolean
  knowledge: boolean
  web: boolean
  python: boolean
  windows: boolean
  native: boolean
  release: boolean
  linux: boolean
}

const DOC_PREFIXES = ['docs/', '.agents/notes/', '.agents/skills/']
const BROAD_PREFIXES = [
  '.github/workflows/',
  'scripts/',
  'vendor/',
  'benchmarks/',
  'packages/test-support/',
  'packages/bundle/',
]
const BROAD_FILES = new Set([
  'package.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  'tsconfig.base.json',
  'tsconfig.client.json',
  'tsconfig.host.json',
  'vitest.config.ts',
  'vitest.expected.config.ts',
  'vitest.shared.ts',
  'vitest.web.config.ts',
])
const KNOWLEDGE_PREFIXES = [
  'packages/context/knowledge-base/',
  'packages/client/ui-knowledge-base/',
]
const KNOWLEDGE_FILES = new Set(['apps/web/tests/knowledge-base.e2e.ts'])
const WEB_PREFIXES = ['apps/web/', 'packages/client/', 'snapshots/web/']
const PYTHON_PREFIXES = ['python/']
const PYTHON_FILES = new Set([
  '.github/workflows/ci-python.yml',
  '.github/workflows/build-exe-for-python-sdk.yml',
  'scripts/smoke-python-runtime.py',
])
const WINDOWS_PREFIXES = [
  'apps/desktop/',
  'apps/desktop-host/',
  'native/',
  'packages/sandbox/sandbox-windows-acl/',
  'packages/subprocess/win32-process/',
]
const WINDOWS_FILES = new Set(['.github/workflows/ci-windows.yml'])
const NATIVE_PREFIXES = ['native/system/']
const RELEASE_FILES = new Set([
  'apps/cli/package.json',
  'apps/desktop/package.json',
  'apps/desktop-host/package.json',
  'apps/desktop-publisher/package.json',
  'apps/web/package.json',
])

function hasPath(path: string, prefixes: readonly string[], files?: ReadonlySet<string>): boolean {
  return files?.has(path) === true || prefixes.some(prefix => path.startsWith(prefix))
}

function isReleaseManifest(path: string): boolean {
  return RELEASE_FILES.has(path)
    || (/^(packages|apps)\/[^/]+\/[^/]+\/package\.json$/u.test(path))
    || /^python\/.*\/(pyproject\.toml|uv\.lock)$/u.test(path)
    || /^scripts\/release\//u.test(path)
}

function isKnownPath(path: string): boolean {
  return hasPath(path, DOC_PREFIXES)
    || /\.(md|mdx)$/u.test(path)
    || hasPath(path, KNOWLEDGE_PREFIXES, KNOWLEDGE_FILES)
    || hasPath(path, WEB_PREFIXES)
    || hasPath(path, PYTHON_PREFIXES, PYTHON_FILES)
    || hasPath(path, WINDOWS_PREFIXES, WINDOWS_FILES)
    || hasPath(path, NATIVE_PREFIXES)
    || path.startsWith('packages/')
    || path.startsWith('apps/')
    || path.startsWith('snapshots/')
}

/**
 * Select CI lanes from repository-relative changed paths.
 * @param paths - Committed or working-tree paths changed by the pull request.
 * @returns Lane switches consumed by the PR workflow.
 */
export function classifyCiPrScope(paths: readonly string[]): CiPrScope {
  const normalized = [...new Set(paths.map(path => path.replaceAll('\\', '/')))]
  if (normalized.length === 0) {
    return {
      docs: false, docsOnly: false, knowledge: false, web: false, python: false,
      windows: false, native: false, release: false, linux: true,
    }
  }
  const broad = normalized.some(path => BROAD_FILES.has(path)
    || BROAD_PREFIXES.some(prefix => path.startsWith(prefix))
    || !isKnownPath(path))
  if (broad) {
    return {
      docs: true, docsOnly: false, knowledge: true, web: true, python: true,
      windows: true, native: true, release: true, linux: true,
    }
  }
  const docs = normalized.some(path => hasPath(path, DOC_PREFIXES) || /\.(md|mdx)$/u.test(path))
  const docsOnly = normalized.every(path => hasPath(path, DOC_PREFIXES) || /\.(md|mdx)$/u.test(path))
  const knowledge = normalized.some(path => hasPath(path, KNOWLEDGE_PREFIXES, KNOWLEDGE_FILES))
  const web = normalized.some(path => hasPath(path, WEB_PREFIXES))
  const python = normalized.some(path => hasPath(path, PYTHON_PREFIXES, PYTHON_FILES))
  const windows = normalized.some(path => hasPath(path, WINDOWS_PREFIXES, WINDOWS_FILES))
  const native = normalized.some(path => hasPath(path, NATIVE_PREFIXES))
  const release = normalized.some(isReleaseManifest)
  const linux = normalized.some(path => path.startsWith('apps/cli/')
    || (path.startsWith('packages/')
      && !hasPath(path, KNOWLEDGE_PREFIXES)
      && !path.startsWith('packages/client/')))
  return { docs, docsOnly, knowledge, web, python, windows, native, release, linux }
}

/**
 * Write GitHub Actions step outputs for one scope.
 * @param scope - Selected lanes.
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
