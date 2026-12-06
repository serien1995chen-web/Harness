import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { Browser, Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { chromium } from 'playwright'
import { launchWebScaffold, type WebScaffold } from './scaffold.ts'
import { connectFreshWorkspace, newEnglishPage } from './support.ts'

const API_KEY = 'kn_live_knowledge_e2e_private_key'

function json(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, {
    'content-type': 'application/json',
    'cache-control': 'no-store',
  })
  response.end(JSON.stringify(body))
}

function envelope(data: unknown) {
  return {
    success: true,
    data,
    requestId: 'request-knowledge-e2e',
    traceId: 'trace-knowledge-e2e',
  }
}

describe('knowledge-base Web integration', () => {
  let browser: Browser
  let scaffold: WebScaffold
  let page: Page
  let server: ReturnType<typeof createServer>
  let baseUrl = ''
  const requests: Array<{ method: string; url: string; authorization: string | undefined }> = []
  const originals = {
    apiKey: process.env.KB_INTEGRATION_API_KEY,
    baseUrl: process.env.KB_INTEGRATION_BASE_URL,
    uiUrl: process.env.KB_INTEGRATION_UI_URL,
    workspaceId: process.env.KB_INTEGRATION_WORKSPACE_ID,
  }

  beforeAll(async () => {
    server = createServer((request: IncomingMessage, response: ServerResponse) => {
      const method = request.method ?? 'GET'
      const url = request.url ?? '/'
      requests.push({ method, url, authorization: request.headers.authorization })
      if (url.startsWith('/v1/knowledge/spaces?')) {
        json(response, 200, envelope({
          items: [
            {
              id: 'folder-policies',
              name: 'Policies',
              kind: 'folder',
              parentSpaceId: null,
              description: 'Policy documents',
            },
            {
              id: 'space-refunds',
              name: 'Refund policy',
              kind: 'space',
              parentSpaceId: 'folder-policies',
              description: 'Refund guidance',
              modelBindings: { embedding: { modelType: 'embedding', modelId: 'embedding-a' } },
            },
            {
              id: 'space-billing',
              name: 'Billing',
              kind: 'space',
              parentSpaceId: 'folder-policies',
              description: 'Billing guidance',
              modelBindings: { embedding: { modelType: 'embedding', modelId: 'embedding-b' } },
            },
          ],
          pageInfo: { hasMore: false, nextCursor: null },
        }))
        return
      }
      if (url === '/dataset/list') {
        response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        response.end('<!doctype html><html><body><h1>Knowledge test workspace</h1></body></html>')
        return
      }
      json(response, 404, {
        success: false,
        error: { code: 'KNOWLEDGE_NOT_FOUND', message: 'fixture route not found' },
        requestId: 'request-knowledge-e2e',
        traceId: 'trace-knowledge-e2e',
      })
    })
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', () => { resolve() })
    })
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
    process.env.KB_INTEGRATION_API_KEY = API_KEY
    process.env.KB_INTEGRATION_BASE_URL = baseUrl
    process.env.KB_INTEGRATION_UI_URL = `${baseUrl}/dataset/list`
    process.env.KB_INTEGRATION_WORKSPACE_ID = 'workspace-knowledge-e2e'
    scaffold = await launchWebScaffold()
    browser = await chromium.launch()
    page = await newEnglishPage(browser)
    await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
    await page.waitForSelector('[class*="frame"]', { timeout: 30_000 })
    await connectFreshWorkspace(page, scaffold.workspaceCwd, 'knowledge-base')
  }, 120_000)

  afterAll(async () => {
    await browser?.close()
    await scaffold?.close()
    await new Promise<void>((resolve, reject) => {
      server?.close((error) => {
        if (error) reject(error)
        else resolve()
      })
    })
    if (originals.apiKey === undefined) delete process.env.KB_INTEGRATION_API_KEY
    else process.env.KB_INTEGRATION_API_KEY = originals.apiKey
    if (originals.baseUrl === undefined) delete process.env.KB_INTEGRATION_BASE_URL
    else process.env.KB_INTEGRATION_BASE_URL = originals.baseUrl
    if (originals.uiUrl === undefined) delete process.env.KB_INTEGRATION_UI_URL
    else process.env.KB_INTEGRATION_UI_URL = originals.uiUrl
    if (originals.workspaceId === undefined) delete process.env.KB_INTEGRATION_WORKSPACE_ID
    else process.env.KB_INTEGRATION_WORKSPACE_ID = originals.workspaceId
  })

  it('selects two Spaces from the Add menu, persists the binding, and opens the management panel', async () => {
    const launcher = page.getByRole('button', { name: 'Add files or run commands', exact: true })
    await launcher.click()
    const menu = page.getByRole('listbox', { name: 'Trigger suggestions' })
    await menu.getByRole('option').first().waitFor({ timeout: 10_000 })
    await menu.getByRole('status').waitFor({ state: 'hidden', timeout: 10_000 })
    const labels = await menu.getByRole('option').allTextContents()
    const file = labels.findIndex(label => label.startsWith('File'))
    const goal = labels.findIndex(label => label.includes('Goal'))
    const plan = labels.findIndex(label => label.includes('Plan'))
    const feedback = labels.findIndex(label => label.includes('Feedback'))
    const knowledge = labels.findIndex(label => label.includes('Knowledge'))
    expect([file, goal, plan, feedback, knowledge].every(index => index >= 0)).toBe(true)
    expect([file, goal, plan, feedback, knowledge]).toEqual(
      [...[file, goal, plan, feedback, knowledge]].sort((left, right) => left - right),
    )

    await menu.getByRole('option').filter({ hasText: 'Knowledge' }).click()
    const dialog = page.getByRole('dialog', { name: 'Select knowledge' })
    await dialog.waitFor()
    await dialog.getByText('Policies', { exact: true }).first().waitFor()
    expect(await dialog.getByRole('checkbox').count()).toBe(2)
    await dialog.getByRole('checkbox', { name: 'Refund policy', exact: true }).check()
    await dialog.getByRole('checkbox', { name: 'Billing', exact: true }).check()
    await dialog.getByRole('button', { name: 'Confirm', exact: true }).click()
    await dialog.waitFor({ state: 'hidden' })
    await page.getByText('2 knowledge bases selected', { exact: true }).waitFor()

    const bindings = scaffold.ctx.sessions.list()
      .flatMap(session => session.snapshotEvents())
      .filter(event => event.type === 'knowledge-base/binding-set')
    expect(bindings).toHaveLength(1)
    const spacesRequest = requests.find(request => request.url.startsWith('/v1/knowledge/spaces?'))
    expect(spacesRequest?.authorization).toBe(`Bearer ${API_KEY}`)

    await page.getByRole('button', { name: 'Knowledge', exact: true }).click()
    await page.locator('[data-knowledge-panel] iframe').waitFor()
    const frame = page.frameLocator('[data-knowledge-panel] iframe')
    await frame.getByRole('heading', { name: 'Knowledge test workspace' }).waitFor()
  }, 60_000)
})
