import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  computeFitTransform,
  findConnectedNodesToRemove,
  type GraphData,
  GraphModel,
  mergeGraphData,
  rotateNodes,
  snapshotPositions
} from './graph-model'

const node = (
  id: string,
  overrides: Partial<GraphData['nodes'][number]> = {}
): GraphData['nodes'][number] => ({
  id,
  label: id,
  type: 'default',
  size: 24,
  ...overrides
})

const link = (
  source: string,
  target: string,
  predicate = 'http://example.com/p'
): GraphData['links'][number] => ({ source, target, predicate })

afterEach(() => {
  vi.restoreAllMocks()
})

describe('fetchRdfData mapping through GraphModel.load', () => {
  it('replaces the graph and returns the loaded node', async () => {
    const model = new GraphModel({
      fetchGraph: () =>
        Promise.resolve({
          nodes: [node('urn:a'), node('urn:b')],
          links: [link('urn:a', 'urn:b')]
        })
    })
    model.subscribe(vi.fn())

    const mainNode = await model.load('urn:a', 20)

    expect(mainNode?.id).toBe('urn:a')
    expect(model.hasNodes()).toBe(true)
    expect(model.getGraph().links).toHaveLength(1)
  })

  it('returns null for an empty graph load', async () => {
    const model = new GraphModel({
      fetchGraph: () => Promise.resolve({ nodes: [], links: [] })
    })

    await expect(model.load('urn:a', 20)).resolves.toBeNull()
    expect(model.hasNodes()).toBe(false)
  })

  it('emits a graph event once per load', async () => {
    const listener = vi.fn()
    const model = new GraphModel({
      fetchGraph: () => Promise.resolve({ nodes: [node('urn:a')], links: [] })
    })
    model.subscribe(listener)

    await model.load('urn:a', 20)

    expect(listener).toHaveBeenCalledWith('graph')
    expect(listener).toHaveBeenCalledTimes(1)
  })
})

describe('GraphModel.expand', () => {
  it('marks the node loading, merges fetched data, and clears the flag', async () => {
    let calls = 0
    const model = new GraphModel({
      fetchGraph: () => {
        calls += 1
        if (calls === 1) {
          return Promise.resolve({
            nodes: [node('urn:a', { isLoading: false })],
            links: []
          })
        }
        return Promise.resolve({
          nodes: [node('urn:b')],
          links: [link('urn:a', 'urn:b', 'http://example.com/knows')]
        })
      }
    })
    await model.load('urn:a', 20)

    const events: string[] = []
    model.subscribe((event) => events.push(event))

    const pending = model.expand('urn:a', 20)

    expect(model.getNode('urn:a')?.isLoading).toBe(true)
    expect(events).toEqual(['graph'])

    await pending

    expect(model.getNode('urn:a')?.isLoading).toBe(false)
    expect(model.getNode('urn:b')).toBeDefined()
    expect(model.getGraph().links).toHaveLength(1)
    expect(events).toEqual(['graph', 'graph'])
  })

  it('expands a node only once', async () => {
    const fetchGraph = vi.fn(() =>
      Promise.resolve<GraphData>({ nodes: [node('urn:b')], links: [] })
    )
    const model = new GraphModel({ fetchGraph })
    await model.load('urn:a', 20)

    await model.expand('urn:a', 20)
    await model.expand('urn:a', 20)

    expect(fetchGraph).toHaveBeenCalledTimes(2)
  })

  it('carries live simulation positions through a merge', async () => {
    let calls = 0
    const model = new GraphModel({
      fetchGraph: () => {
        calls += 1
        return calls === 1
          ? Promise.resolve({ nodes: [node('urn:a')], links: [] })
          : Promise.resolve({ nodes: [node('urn:b')], links: [] })
      }
    })
    await model.load('urn:a', 20)
    const original = model.getNode('urn:a')
    if (original) {
      original.x = 123
      original.y = 456
    }

    await model.expand('urn:a', 20)

    expect(model.getNode('urn:a')?.x).toBe(123)
    expect(model.getNode('urn:a')?.y).toBe(456)
  })

  it('still clears the loading flag when the fetch returns nothing new', async () => {
    let calls = 0
    const model = new GraphModel({
      fetchGraph: () => {
        calls += 1
        return calls === 1
          ? Promise.resolve({ nodes: [node('urn:a')], links: [] })
          : Promise.resolve({ nodes: [], links: [] })
      }
    })
    await model.load('urn:a', 20)

    await model.expand('urn:a', 20)

    expect(model.getNode('urn:a')?.isLoading).toBe(false)
    expect(model.getGraph().nodes).toHaveLength(1)
  })
})

describe('mergeGraphData', () => {
  it('adds only unseen nodes and links', () => {
    const prev: GraphData = {
      nodes: [node('urn:a'), node('urn:b')],
      links: [link('urn:a', 'urn:b')]
    }
    const next: GraphData = {
      nodes: [node('urn:a'), node('urn:b'), node('urn:c')],
      links: [link('urn:a', 'urn:b'), link('urn:a', 'urn:c')]
    }

    const merged = mergeGraphData(prev, next, 'urn:a')

    expect(merged.nodes.map((n) => n.id)).toEqual(['urn:a', 'urn:b', 'urn:c'])
    expect(merged.nodes).toHaveLength(3)
    expect(merged.links).toHaveLength(2)
  })

  it('clears the loading flag on the expanded node and keeps its identity', () => {
    const expanded = node('urn:a', { isLoading: true })
    const prev: GraphData = { nodes: [expanded], links: [] }

    const merged = mergeGraphData(prev, { nodes: [], links: [] }, 'urn:a')

    expect(merged.nodes[0].isLoading).toBe(false)
    expect(merged.nodes[0]).not.toBe(expanded)
  })

  it('deduplicates links against merged links that reference node objects', () => {
    const objectB = node('urn:b')
    const prev: GraphData = {
      nodes: [node('urn:a'), objectB],
      links: [{ source: 'urn:a', target: objectB, predicate: 'p' }]
    }
    const next: GraphData = {
      nodes: [node('urn:a'), node('urn:b')],
      links: [link('urn:a', 'urn:b', 'p')]
    }

    const merged = mergeGraphData(prev, next, 'urn:a')

    expect(merged.links).toHaveLength(1)
  })
})

describe('findConnectedNodesToRemove', () => {
  it('removes the node and its exclusive downstream chain', () => {
    const links = [link('a', 'b'), link('b', 'c'), link('c', 'd')]

    expect(findConnectedNodesToRemove(links, 'a')).toEqual(
      new Set(['a', 'b', 'c', 'd'])
    )
  })

  it('keeps a target that another surviving node still feeds', () => {
    const links = [link('a', 'b'), link('z', 'b')]

    expect(findConnectedNodesToRemove(links, 'a')).toEqual(new Set(['a']))
  })

  it('removes a target whose every incoming link starts from removed nodes', () => {
    const links = [link('a', 'b'), link('b', 'c'), link('a', 'c')]

    expect(findConnectedNodesToRemove(links, 'a')).toEqual(
      new Set(['a', 'b', 'c'])
    )
  })
})

describe('GraphModel.remove', () => {
  it('prunes removed nodes and their links and reports the ids', async () => {
    const model = new GraphModel({
      fetchGraph: () =>
        Promise.resolve({
          nodes: [node('urn:a'), node('urn:b'), node('urn:c')],
          links: [link('urn:a', 'urn:b'), link('urn:b', 'urn:c')]
        })
    })
    await model.load('urn:a', 20)

    const removed = model.remove('urn:a')

    expect(removed).toEqual(new Set(['urn:a', 'urn:b', 'urn:c']))
    expect(model.hasNodes()).toBe(false)
    expect(model.getGraph().links).toHaveLength(0)
  })
})

describe('GraphModel pinning', () => {
  it('toggles one pin with frozen coordinates', async () => {
    const model = new GraphModel({
      fetchGraph: () =>
        Promise.resolve({
          nodes: [node('urn:a', { x: 10, y: 20 })],
          links: []
        })
    })
    await model.load('urn:a', 20)

    model.togglePin('urn:a')
    expect(model.hasPinnedNodes()).toBe(true)
    expect(model.pinnedCount()).toBe(1)
    expect(model.getNode('urn:a')?.fx).toBe(10)
    expect(model.getNode('urn:a')?.fy).toBe(20)

    model.togglePin('urn:a')
    expect(model.hasPinnedNodes()).toBe(false)
    expect(model.getNode('urn:a')?.fx).toBeNull()
  })

  it('pins all when none pinned and unpins all otherwise', async () => {
    const model = new GraphModel({
      fetchGraph: () =>
        Promise.resolve({
          nodes: [node('urn:a', { x: 1, y: 2 }), node('urn:b', { x: 3, y: 4 })],
          links: []
        })
    })
    await model.load('urn:a', 20)

    model.togglePinAll()
    expect(model.pinnedCount()).toBe(2)

    model.togglePinAll()
    expect(model.pinnedCount()).toBe(0)
  })

  it('derives the pinned count from the fixed flags', async () => {
    const model = new GraphModel({
      fetchGraph: () =>
        Promise.resolve({
          nodes: [
            node('urn:a', { fixed: true }),
            node('urn:b'),
            node('urn:c', { fixed: true })
          ],
          links: []
        })
    })
    await model.load('urn:a', 20)

    expect(model.pinnedCount()).toBe(2)
    expect(model.hasPinnedNodes()).toBe(true)
  })

  it('emits stats for drag pins and graph for toggles', async () => {
    const events: string[] = []
    const model = new GraphModel({
      fetchGraph: () => Promise.resolve({ nodes: [node('urn:a')], links: [] })
    })
    await model.load('urn:a', 20)
    model.subscribe((event) => events.push(event))

    model.noteDragPin()
    model.togglePin('urn:a')

    expect(events).toEqual(['stats', 'graph'])
  })
})

describe('rotateNodes', () => {
  it('rotates positions around the center', () => {
    const nodes = [node('n', { x: 100, y: 0 })]
    const initial = snapshotPositions(nodes)

    rotateNodes(nodes, initial, Math.PI / 2, 0, 0)

    expect(nodes[0].x).toBeCloseTo(0)
    expect(nodes[0].y).toBeCloseTo(100)
  })

  it('moves pin coordinates with the rotation and clears them otherwise', () => {
    const fixed = node('f', { x: 50, y: 0, fixed: true })
    const free = node('r', { x: 50, y: 0 })
    const nodes = [fixed, free]
    const initial = snapshotPositions(nodes)

    rotateNodes(nodes, initial, Math.PI, 0, 0)

    expect(fixed.fx).toBeCloseTo(-50)
    expect(fixed.fy).toBeCloseTo(0)
    expect(free.fx).toBeNull()
    expect(free.fy).toBeNull()
  })

  it('leaves nodes missing from the snapshot untouched', () => {
    const nodes = [node('new', { x: 7, y: 8 })]

    rotateNodes(nodes, [{ id: 'gone', x: 0, y: 0 }], Math.PI, 0, 0)

    expect(nodes[0].x).toBe(7)
    expect(nodes[0].y).toBe(8)
  })
})

describe('computeFitTransform', () => {
  it('returns null for an empty graph', () => {
    expect(computeFitTransform([], 800, 600)).toBeNull()
  })

  it('fits the bounds with padding and clamps the scale', () => {
    const nodes = [node('a', { x: 0, y: 0 }), node('b', { x: 100, y: 0 })]
    const transform = computeFitTransform(nodes, 800, 600)

    expect(transform).not.toBeNull()
    expect(transform?.centerX).toBe(50)
    expect(transform?.centerY).toBe(0)
    expect(transform?.scale).toBe(1.5)
  })

  it('scales down for a graph wider than the viewport', () => {
    const nodes = [
      node('a', { x: 0, y: 0, size: 1 }),
      node('b', { x: 1000, y: 0, size: 1 })
    ]
    const transform = computeFitTransform(nodes, 500, 500)

    expect(transform?.scale).toBeCloseTo(500 / 1102, 5)
  })
})
