import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { Browser, Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { chromium } from 'playwright'
import { createAssistantMessage, createUserMessage } from '@deepseek-ai/dsh-llm'
import { launchWebScaffold, type WebScaffold } from './scaffold.ts'
import { connectFreshWorkspace, newEnglishPage, revealNavigationDrawer } from './support.ts'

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
    bridgeSecret: process.env.KB_DSH_BRIDGE_SECRET,
  }

  beforeAll(async () => {
    server = createServer((request: IncomingMessage, response: ServerResponse) => {
      const method = request.method ?? 'GET'
      const url = request.url ?? '/'
      requests.push({ method, url, authorization: request.headers.authorization })
      if (url === '/v1/knowledge/teams') {
        json(response, 200, envelope({
          items: [{
            teamId: 'workspace-knowledge-e2e',
            name: 'Knowledge test workspace',
            status: 'active',
          }],
          invitations: [],
        }))
        return
      }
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
            {
              id: 'space-claims',
              name: 'Claims',
              kind: 'space',
              parentSpaceId: 'folder-policies',
              description: 'Claims guidance',
              modelBindings: {
                llm: {
                  modelType: 'llm',
                  modelId: 'deepseek-v4.1-flash',
                  displayName: 'DeepSeek V4.1 Flash',
                },
                embedding: {
                  modelType: 'embedding',
                  modelId: 'embedding-c',
                  displayName: 'Qwen embedding',
                },
              },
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
    process.env.KB_DSH_BRIDGE_SECRET = ''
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
    if (originals.bridgeSecret === undefined) delete process.env.KB_DSH_BRIDGE_SECRET
    else process.env.KB_DSH_BRIDGE_SECRET = originals.bridgeSecret
  })

  it('opens the Knowledge workspace and keeps multi-Space counts in each Session panel', async () => {
    const currentSession = () => page.evaluate(() => {
      const stored = localStorage.getItem('dsh.sessions.current')
      return stored === null ? null : (JSON.parse(stored) as { sessionId: string }).sessionId
    })
    const findSession = (id: string) =>
      scaffold.ctx.sessions.list().find(session => String(session.id) === id)
    const openPicker = async () => {
      await page.getByRole('button', { name: 'Add files or run commands', exact: true }).click()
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
      expect(await dialog.getByRole('checkbox').count()).toBe(3)
      expect(await dialog.getByRole('region', { name: 'Selected knowledge' }).count()).toBe(0)
      expect(await dialog.getByText('No knowledge selected', { exact: true }).count()).toBe(0)
      expect(await dialog.getByText(/knowledge bases selected/u).count()).toBe(0)
      expect(await dialog.getByText(/saved for this chat/u).count()).toBe(0)
      return dialog
    }
    const choose = async (selected: readonly string[]) => {
      const dialog = await openPicker()
      const initialBox = await dialog.boundingBox()
      for (const name of ['Refund policy', 'Billing', 'Claims']) {
        const box = dialog.getByRole('checkbox', { name, exact: true })
        if (selected.includes(name)) await box.check()
        else await box.uncheck()
      }
      expect(await dialog.getByRole('region', { name: 'Selected knowledge' }).count()).toBe(0)
      expect(await dialog.getByText('No knowledge selected', { exact: true }).count()).toBe(0)
      const selectedBox = await dialog.boundingBox()
      expect(selectedBox?.width).toBe(initialBox?.width)
      expect(selectedBox?.height).toBe(initialBox?.height)
      await dialog.getByRole('button', { name: 'Confirm', exact: true }).click()
      await dialog.waitFor({ state: 'hidden' })
    }
    const createSession = async () => {
      const created = page.waitForResponse('**/api/session/create')
      await page.getByRole('button', { name: 'New session', exact: true }).last().click()
      const response = await created
      const body = await response.json() as { result: { ok: boolean; value: { sessionId: string } } }
      expect(body.result.ok).toBe(true)
      const id = body.result.value.sessionId
      await page.locator(`[data-conversation-session="${id}"]`).waitFor()
      await expect.poll(currentSession).toBe(id)
      return id
    }
    const switchTo = async (id: string) => {
      await page.locator(`[role="treeitem"][data-row-key$="${id}"]`).click()
      await page.locator(`[data-conversation-session="${id}"]`).waitFor()
    }
    const sessionKnowledge = () =>
      page.locator('[data-session-panel-section="knowledge-base"]')
    const ensureSessionPanel = async () => {
      if (await sessionKnowledge().isVisible()) return
      const show = page.getByRole('button', { name: 'Session panel', exact: true })
      if (await show.count() > 0) await show.click()
      await sessionKnowledge().waitFor()
    }
    const openKnowledge = async () => {
      await revealNavigationDrawer(page, 'en')
      await page.getByRole('button', { name: 'Knowledge', exact: true }).click()
      const panel = page.locator('[data-knowledge-panel]')
      await panel.waitFor()
      const frame = panel.locator('iframe')
      await Promise.race([
        frame.waitFor({ timeout: 30_000 }),
        panel.getByRole('alert').waitFor({ timeout: 30_000 }),
      ])
      if (await frame.count() === 0) {
        throw new Error(
          `Knowledge panel did not mount: ${await panel.innerText()} requests=${JSON.stringify(requests)}`,
        )
      }
      await frame.waitFor()
    }
    const seedCurrentSession = async (id: string, text: string) => {
      const session = findSession(id)
      if (session === undefined) throw new Error(`Session ${id} is not live`)
      session.append('turn/start', { turn: 1 })
      const user = session.append('user/message', createUserMessage({
        content: [{ type: 'text', text }],
        source: { kind: 'user' },
      }), { surfaceOp: 'append' })
      session.append('session/title', {
        title: text,
        messageSeqs: [user.seq],
        source: { kind: 'fallback' },
      })
      session.append('step/start', { turn: 1, step: 1 })
      session.append('assistant/message', {
        stream: [],
        turn: 1,
        step: 1,
        message: createAssistantMessage({
          content: [{ type: 'text', text: 'Knowledge context seeded.' }],
          source: { provider: 'deepseek-official', model: 'deepseek-v4-flash' },
        }),
      }, { surfaceOp: 'append' })
      session.append('step/end', { turn: 1, step: 1 })
      session.append('turn/end', { turn: 1, reason: { kind: 'completed' } })
      await expect(scaffold.ctx.sessions.flush(session)).resolves.toBe(true)
      await page.locator(`[role="treeitem"][data-row-key$="${id}"]`).waitFor()
    }

    const first = await currentSession()
    expect(first).not.toBeNull()
    await openKnowledge()
    await page.reload({ waitUntil: 'load' })
    await openKnowledge()
    expect(await page.locator('[data-knowledge-panel] h1').count()).toBe(0)
    const managementFrame = page.frameLocator('[data-knowledge-panel] iframe')
    await managementFrame.getByRole('heading', { name: 'Knowledge test workspace' }).waitFor()
    await page.locator(`[role="treeitem"][data-row-key$="${first}"]`).click()
    await page.locator(`[data-conversation-session="${first}"]`).waitFor()

    await choose(['Refund policy', 'Billing'])
    expect(await page.locator('[data-knowledge-binding]').count()).toBe(0)
    const bindings = scaffold.ctx.sessions.list()
      .flatMap(session => session.snapshotEvents())
      .filter(event => event.type === 'knowledge-base/binding-set')
    expect(bindings).toHaveLength(1)
    const spacesRequest = requests.find(request => request.url.startsWith('/v1/knowledge/spaces?'))
    expect(spacesRequest?.authorization).toBe(`Bearer ${API_KEY}`)
    await seedCurrentSession(first!, 'First knowledge conversation')
    await ensureSessionPanel()
    await sessionKnowledge().getByText('2 knowledge bases selected', { exact: true }).waitFor()

    const second = await createSession()
    await choose(['Refund policy', 'Billing', 'Claims'])
    await seedCurrentSession(second, 'Second knowledge conversation')
    await ensureSessionPanel()
    await sessionKnowledge().getByText('3 knowledge bases selected', { exact: true }).waitFor()
    await switchTo(first!)
    await ensureSessionPanel()
    await sessionKnowledge().getByText('2 knowledge bases selected', { exact: true }).waitFor()
    await page.reload({ waitUntil: 'load' })
    await openKnowledge()
    await page.locator(`[role="treeitem"][data-row-key$="${first}"]`).click()
    await page.locator(`[data-conversation-session="${first}"]`).waitFor()
    await ensureSessionPanel()
    await sessionKnowledge().getByText('2 knowledge bases selected', { exact: true }).waitFor()

    await choose(['Refund policy'])
    await ensureSessionPanel()
    await sessionKnowledge().getByText('1 knowledge bases selected', { exact: true }).waitFor()
    await switchTo(second)
    await ensureSessionPanel()
    await sessionKnowledge().getByText('3 knowledge bases selected', { exact: true }).waitFor()
    await sessionKnowledge().getByRole('button', { name: 'Manage knowledge selection' }).click()
    await page.getByRole('dialog', { name: 'Select knowledge' }).waitFor()
  }, 120_000)
})
