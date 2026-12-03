import type { KnowledgeSpaceSummary } from '@deepseek-ai/dsh-knowledge-base/types'

/** One search-visible knowledge node with its parent path and tree depth. */
export interface KnowledgeDisplayNode {
  readonly space: KnowledgeSpaceSummary
  readonly depth: number
  readonly path: readonly string[]
}

function matches(space: KnowledgeSpaceSummary, term: string): boolean {
  return `${space.name}\n${space.description}\n${space.embeddingModel ?? ''}`
    .toLocaleLowerCase()
    .includes(term)
}

/**
 * Order knowledge nodes by folder ancestry and retain matching paths only.
 * @param spaces - accessible folder and Space records.
 * @param query - user-entered search text.
 * @returns the visible hierarchy in stable parent-before-child order.
 */
export function arrangeKnowledgeSpaces(
  spaces: readonly KnowledgeSpaceSummary[],
  query: string,
): KnowledgeDisplayNode[] {
  const byId = new Map(spaces.map(space => [space.id, space]))
  const children = new Map<string | null, KnowledgeSpaceSummary[]>()
  for (const space of spaces) {
    const parent = space.parentSpaceId !== null && byId.has(space.parentSpaceId)
      ? space.parentSpaceId
      : null
    const siblings = children.get(parent) ?? []
    siblings.push(space)
    children.set(parent, siblings)
  }
  const term = query.trim().toLocaleLowerCase()
  const visible = new Set<string>()
  if (term.length === 0) {
    for (const space of spaces) visible.add(space.id)
  } else {
    const includeAncestors = (space: KnowledgeSpaceSummary): void => {
      let current: KnowledgeSpaceSummary | undefined = space
      const seen = new Set<string>()
      while (current !== undefined && !seen.has(current.id)) {
        seen.add(current.id)
        visible.add(current.id)
        current = current.parentSpaceId === null ? undefined : byId.get(current.parentSpaceId)
      }
    }
    const includeDescendants = (id: string): void => {
      for (const child of children.get(id) ?? []) {
        if (visible.has(child.id)) continue
        visible.add(child.id)
        includeDescendants(child.id)
      }
    }
    for (const space of spaces) {
      if (!matches(space, term)) continue
      includeAncestors(space)
      if (space.kind === 'folder') includeDescendants(space.id)
    }
  }

  const ordered: KnowledgeDisplayNode[] = []
  const emitted = new Set<string>()
  const emit = (space: KnowledgeSpaceSummary, depth: number, path: readonly string[]): void => {
    if (emitted.has(space.id)) return
    emitted.add(space.id)
    if (visible.has(space.id)) ordered.push({ space, depth, path })
    const nextPath = visible.has(space.id) ? [...path, space.name] : path
    for (const child of (children.get(space.id) ?? [])
      .toSorted((left, right) => left.name.localeCompare(right.name))) {
      emit(child, depth + 1, nextPath)
    }
  }
  for (const root of (children.get(null) ?? [])
    .toSorted((left, right) => left.name.localeCompare(right.name))) {
    emit(root, 0, [])
  }
  for (const space of spaces) {
    if (!emitted.has(space.id)) emit(space, 0, [])
  }
  return ordered
}
