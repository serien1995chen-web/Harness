import { describe, expect, it } from 'vitest'
import { arrangeKnowledgeSpaces } from '../src/client/tree'

const spaces = [
  {
    id: 'folder-root',
    name: 'Policies',
    kind: 'folder' as const,
    parentSpaceId: null,
    description: 'Policy documents',
  },
  {
    id: 'folder-child',
    name: 'Billing',
    kind: 'folder' as const,
    parentSpaceId: 'folder-root',
    description: 'Billing documents',
  },
  {
    id: 'space-refund',
    name: 'Refund policy',
    kind: 'space' as const,
    parentSpaceId: 'folder-child',
    description: 'Refund guidance',
    embeddingModel: 'embedding-a',
  },
  {
    id: 'space-support',
    name: 'Support',
    kind: 'space' as const,
    parentSpaceId: null,
    description: 'Support documents',
  },
]

describe('knowledge display tree', () => {
  it('orders folders before children and keeps only Spaces selectable by node kind', () => {
    const nodes = arrangeKnowledgeSpaces(spaces, '')
    expect(nodes.map(node => [node.space.id, node.depth, node.path])).toEqual([
      ['folder-root', 0, []],
      ['folder-child', 1, ['Policies']],
      ['space-refund', 2, ['Policies', 'Billing']],
      ['space-support', 0, []],
    ])
    expect(nodes.filter(node => node.space.kind === 'space')).toHaveLength(2)
  })

  it('retains matching ancestors and includes descendants of a matching folder', () => {
    expect(arrangeKnowledgeSpaces(spaces, 'refund').map(node => node.space.id)).toEqual([
      'folder-root',
      'folder-child',
      'space-refund',
    ])
    expect(arrangeKnowledgeSpaces(spaces, 'policies').map(node => node.space.id)).toEqual([
      'folder-root',
      'folder-child',
      'space-refund',
    ])
    expect(arrangeKnowledgeSpaces(spaces, 'embedding-a').map(node => node.space.id)).toEqual([
      'folder-root',
      'folder-child',
      'space-refund',
    ])
  })
})
