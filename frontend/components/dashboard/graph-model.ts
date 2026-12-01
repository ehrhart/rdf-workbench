'use client'

import { executeQuery } from '@/lib/triplestore'
import { shortenUri } from '@/lib/utils'
import type { SparqlBindingValue } from '@/types'

export interface Node {
  id: string
  label: string
  type: string
  size: number
  x?: number
  y?: number
  fx?: number | null
  fy?: number | null
  fixed?: boolean
  isLoading?: boolean
  rdfType?: string | null
}

export interface Link {
  source: string | Node
  target: string | Node
  predicate: string
}

export interface GraphData {
  nodes: Node[]
  links: Link[]
}

type QueryBinding = {
  p: SparqlBindingValue
  o: SparqlBindingValue
  subjRdfType?: SparqlBindingValue
  rdfType?: SparqlBindingValue
}

const MAX_FIT_ZOOM_SCALE = 1.5
const FIT_PADDING = 50

const endpointId = (endpoint: string | Node): string =>
  typeof endpoint === 'string' ? endpoint : endpoint.id

const linkKey = (link: Link): string =>
  `${endpointId(link.source)}-${link.predicate}-${endpointId(link.target)}`

export const fetchRdfData = async (
  uri: string,
  limit: number = Infinity
): Promise<GraphData> => {
  try {
    const query = `
      PREFIX rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#>
      SELECT ?p ?o ?subjRdfType ?rdfType
      WHERE {
        <${uri}> ?p ?o .
        OPTIONAL { <${uri}> rdf:type ?subjRdfType }
        OPTIONAL { ?o rdf:type ?rdfType }
      }
      ${limit === Infinity ? '' : `LIMIT ${limit}`}
    `
    const result = await executeQuery(query)

    if (result.kind !== 'bindings') {
      return { nodes: [], links: [] }
    }

    const nodes: Node[] = []
    const links: Link[] = []
    const addedNodes = new Set<string>([uri])
    const processedObjects = new Map<string, { rdfType: string | null }>()

    let nodeType: string | null = null
    for (const binding of result.bindings as QueryBinding[]) {
      if (binding.subjRdfType?.value) {
        nodeType = binding.subjRdfType.value
        break
      }
    }

    nodes.push({
      id: uri,
      label: shortenUri(uri),
      type: 'default',
      size: 24,
      rdfType: nodeType
    })

    ;(result.bindings as QueryBinding[]).forEach((binding: QueryBinding) => {
      const object = binding.o.value

      if (
        binding.p.value === 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type' &&
        binding.o.type === 'uri'
      ) {
        if (!processedObjects.has(uri)) {
          processedObjects.set(uri, { rdfType: binding.o.value })
        }
      }

      if (
        binding.o.type === 'uri' &&
        binding.rdfType &&
        binding.rdfType.value
      ) {
        processedObjects.set(object, { rdfType: binding.rdfType.value })
      }
    })

    ;(result.bindings as QueryBinding[]).forEach((binding: QueryBinding) => {
      const predicate = binding.p.value
      const object = binding.o.value

      if (!addedNodes.has(object) && binding.o.type === 'uri') {
        const objInfo = processedObjects.get(object) || { rdfType: null }

        nodes.push({
          id: object,
          label: shortenUri(object),
          type: 'default',
          size: 24,
          rdfType: objInfo.rdfType
        })
        addedNodes.add(object)
      }

      if (binding.o.type === 'uri') {
        links.push({
          source: uri,
          target: object,
          predicate
        })
      }
    })

    return { nodes, links }
  } catch (error) {
    console.error('Error fetching RDF data:', error)
    return { nodes: [], links: [] }
  }
}

export interface MergeGraphDataResult {
  nodes: Node[]
  links: Link[]
}

/**
 * Merges a freshly fetched graph into the current one. Existing node objects
 * keep their identity so the d3 simulation retains their live positions; only
 * the expanded node is replaced to clear its loading flag.
 */
export const mergeGraphData = (
  prev: GraphData,
  next: GraphData,
  expandedNodeId: string
): MergeGraphDataResult => {
  const existingNodeIds = new Set(prev.nodes.map((node) => node.id))
  const existingLinkIds = new Set(prev.links.map(linkKey))

  const addedNodes = next.nodes.filter((node) => !existingNodeIds.has(node.id))
  const addedLinks = next.links.filter(
    (link) => !existingLinkIds.has(linkKey(link))
  )

  const nodes = prev.nodes
    .map((node) =>
      node.id === expandedNodeId ? { ...node, isLoading: false } : node
    )
    .concat(addedNodes)
  const links = [...prev.links, ...addedLinks]

  return { nodes, links }
}

/**
 * Collects the ids to remove when deleting a node: the node itself plus every
 * strictly downstream node that would otherwise be orphaned. A target survives
 * while at least one of its incoming links starts from a surviving node.
 */
export const findConnectedNodesToRemove = (
  links: Link[],
  startId: string
): Set<string> => {
  const nodesToRemove = new Set<string>([startId])

  const findConnectedNodes = (nodeId: string) => {
    const outgoingLinks = links.filter(
      (link) => endpointId(link.source) === nodeId
    )

    outgoingLinks.forEach((link) => {
      const targetId = endpointId(link.target)

      if (!nodesToRemove.has(targetId)) {
        const incomingLinks = links.filter(
          (l) => endpointId(l.target) === targetId
        )

        const shouldRemove = incomingLinks.every((link) =>
          nodesToRemove.has(endpointId(link.source))
        )

        if (shouldRemove) {
          nodesToRemove.add(targetId)
          findConnectedNodes(targetId)
        }
      }
    })
  }

  findConnectedNodes(startId)

  return nodesToRemove
}

export interface RotatedPosition {
  id: string
  x: number
  y: number
}

export const rotateNodes = (
  nodes: Node[],
  initialPositions: RotatedPosition[],
  angle: number,
  centerX: number,
  centerY: number
): void => {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)

  for (const node of nodes) {
    const initialPosition = initialPositions.find((p) => p.id === node.id)
    if (!initialPosition) continue

    const dx = initialPosition.x - centerX
    const dy = initialPosition.y - centerY

    const newX = centerX + dx * cos - dy * sin
    const newY = centerY + dx * sin + dy * cos

    node.x = newX
    node.y = newY
    node.fx = node.fixed ? newX : null
    node.fy = node.fixed ? newY : null
  }
}

export const snapshotPositions = (nodes: Node[]): RotatedPosition[] =>
  nodes.map((node) => ({
    id: node.id,
    x: node.x || 0,
    y: node.y || 0
  }))

export interface FitTransform {
  scale: number
  centerX: number
  centerY: number
}

/**
 * Computes the zoom transform that fits all nodes inside the viewport.
 * Returns null for an empty graph; the caller applies it with d3.zoomIdentity.
 */
export const computeFitTransform = (
  nodes: Node[],
  width: number,
  height: number
): FitTransform | null => {
  if (nodes.length === 0) return null

  const bounds = nodes.reduce(
    (acc, node) => {
      const x = node.x || 0
      const y = node.y || 0
      const nodeSize = node.size || 24

      return {
        minX: Math.min(acc.minX, x - nodeSize),
        minY: Math.min(acc.minY, y - nodeSize),
        maxX: Math.max(acc.maxX, x + nodeSize),
        maxY: Math.max(acc.maxY, y + nodeSize)
      }
    },
    { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
  )

  bounds.minX -= FIT_PADDING
  bounds.minY -= FIT_PADDING
  bounds.maxX += FIT_PADDING
  bounds.maxY += FIT_PADDING

  const graphWidth = bounds.maxX - bounds.minX
  const graphHeight = bounds.maxY - bounds.minY

  const scaleX = width / graphWidth
  const scaleY = height / graphHeight
  const scale = Math.min(scaleX, scaleY, MAX_FIT_ZOOM_SCALE)

  const centerX = (bounds.minX + bounds.maxX) / 2
  const centerY = (bounds.minY + bounds.maxY) / 2

  return { scale, centerX, centerY }
}

export type GraphModelEvent = 'graph' | 'stats'
export type GraphModelListener = (event: GraphModelEvent) => void

export interface GraphRotateHandlers {
  onFrame: () => void
  onDone: () => void
}

/**
 * Imperative owner of the graph's nodes and links. Loads, expansions, removals,
 * pinning and rotation all mutate the model; listeners hear 'graph' when the
 * drawn structure changed and 'stats' when only counters moved.
 */
export class GraphModel {
  private nodes: Node[] = []
  private links: Link[] = []
  private expandedNodes = new Set<string>()
  private readonly listeners = new Set<GraphModelListener>()
  private readonly fetchGraph: (
    uri: string,
    limit: number
  ) => Promise<GraphData>

  constructor(options: { fetchGraph?: typeof fetchRdfData } = {}) {
    this.fetchGraph = options.fetchGraph ?? fetchRdfData
  }

  subscribe(listener: GraphModelListener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private emit(event: GraphModelEvent): void {
    for (const listener of [...this.listeners]) {
      listener(event)
    }
  }

  getGraph(): GraphData {
    return { nodes: this.nodes, links: this.links }
  }

  getNode(id: string): Node | undefined {
    return this.nodes.find((node) => node.id === id)
  }

  hasNodes(): boolean {
    return this.nodes.length > 0
  }

  hasPinnedNodes(): boolean {
    return this.nodes.some((node) => node.fixed)
  }

  pinnedCount(): number {
    return this.nodes.reduce((acc, node) => (node.fixed ? acc + 1 : acc), 0)
  }

  /** Replaces the whole graph with the data for one URI and returns its node. */
  async load(uri: string, limit: number): Promise<Node | null> {
    this.expandedNodes = new Set()

    const data = await this.fetchGraph(uri, limit)
    this.nodes = data.nodes
    this.links = data.links

    this.emit('graph')

    return this.nodes.find((node) => node.id === uri) ?? null
  }

  /** Fetches a node's connections and merges them into the graph. */
  async expand(nodeOrId: Node | string, limit: number): Promise<void> {
    const id = typeof nodeOrId === 'string' ? nodeOrId : nodeOrId.id
    if (this.expandedNodes.has(id)) return

    const node = this.getNode(id)
    if (node) {
      node.isLoading = true
      this.emit('graph')
    }

    const next = await this.fetchGraph(id, limit)

    this.expandedNodes.add(id)

    const merged = mergeGraphData(this.getGraph(), next, id)
    this.nodes = merged.nodes
    this.links = merged.links

    this.emit('graph')
  }

  /** Removes a node and any nodes it exclusively feeds. Returns removed ids. */
  remove(nodeOrId: Node | string): Set<string> {
    const id = typeof nodeOrId === 'string' ? nodeOrId : nodeOrId.id

    const nodesToRemove = findConnectedNodesToRemove(this.links, id)

    this.nodes = this.nodes.filter((node) => !nodesToRemove.has(node.id))
    this.links = this.links.filter(
      (link) =>
        !nodesToRemove.has(endpointId(link.source)) &&
        !nodesToRemove.has(endpointId(link.target))
    )

    this.emit('graph')

    return nodesToRemove
  }

  /** Toggles one node's pin, freezing or freeing it at its current position. */
  togglePin(nodeOrId: Node | string): void {
    const node =
      typeof nodeOrId === 'string' ? this.getNode(nodeOrId) : nodeOrId
    if (!node) return

    node.fixed = !node.fixed
    node.fx = node.fixed ? node.x : null
    node.fy = node.fixed ? node.y : null

    this.emit('graph')
  }

  /** Pins every node when none is pinned, otherwise unpins them all. */
  togglePinAll(): void {
    const shouldFix = this.pinnedCount() === 0

    for (const node of this.nodes) {
      node.fixed = shouldFix
      node.fx = shouldFix ? node.x : null
      node.fy = shouldFix ? node.y : null
    }

    this.emit('graph')
  }

  /** Records a pin made through a drag, so pin counters stay in sync. */
  noteDragPin(): void {
    this.emit('stats')
  }

  /**
   * Rotates the graph by whole degrees around the given center over 500ms,
   * mutating node positions per frame without any render-framework work.
   */
  rotate(
    degrees: number,
    centerX: number,
    centerY: number,
    handlers: GraphRotateHandlers
  ): void {
    const totalAngle = (degrees * Math.PI) / 180
    const duration = 500
    const startTime = Date.now()

    const initialPositions = snapshotPositions(this.nodes)

    const easeOutCubic = (t: number): number => 1 - (1 - t) ** 3

    const animateRotation = () => {
      const elapsed = Date.now() - startTime
      const progress = Math.min(elapsed / duration, 1)
      const easedProgress = easeOutCubic(progress)
      const currentAngle = totalAngle * easedProgress

      rotateNodes(this.nodes, initialPositions, currentAngle, centerX, centerY)
      handlers.onFrame()

      if (progress < 1) {
        requestAnimationFrame(animateRotation)
      } else {
        handlers.onDone()
      }
    }

    requestAnimationFrame(animateRotation)
  }

  /** Computes the transform that fits the graph in the viewport. */
  fit(width: number, height: number): FitTransform | null {
    return computeFitTransform(this.nodes, width, height)
  }
}
