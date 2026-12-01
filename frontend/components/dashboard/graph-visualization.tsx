'use client'

import * as d3 from 'd3'
import {
  LinkIcon,
  MaximizeIcon,
  MinusIcon,
  PlusIcon,
  RotateCcwIcon,
  RotateCwIcon,
  UnlinkIcon,
  XCircleIcon,
  XIcon
} from 'lucide-react'
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore
} from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger
} from '@/components/ui/tooltip'
import { shortenUri } from '@/lib/utils'
import { GraphModel, type Link, type Node } from './graph-model'
import NodeInfoPanel from './node-info-panel'

export default function GraphVisualization({
  initialUri,
  autoSelectNode
}: {
  initialUri: string
  autoSelectNode?: boolean
}) {
  const svgRef = useRef<SVGSVGElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const simulationRef = useRef<d3.Simulation<Node, Link> | null>(null)
  const zoomRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null)
  const clickTimerRef = useRef<NodeJS.Timeout | null>(null)
  const graphFittedRef = useRef(false)
  const widthRef = useRef(1000)
  const heightRef = useRef(800)
  const renderPositionsRef = useRef<(() => void) | null>(null)
  const rebuildSceneRef = useRef<(() => void) | null>(null)

  const modelRef = useRef<GraphModel | null>(null)
  if (!modelRef.current) {
    modelRef.current = new GraphModel()
  }
  const model = modelRef.current

  const [selectedNode, setSelectedNode] = useState<Node | null>(null)
  const [showInfoPanel, setShowInfoPanel] = useState(false)
  const [linksLimit, setLinksLimit] = useState(20)
  const [showLinksText, setShowLinksText] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const subscribeToModel = useCallback(
    (onStoreChange: () => void) => model.subscribe(() => onStoreChange()),
    [model]
  )
  const hasNodes = useSyncExternalStore(
    subscribeToModel,
    () => model.hasNodes(),
    () => model.hasNodes()
  )
  const hasPinnedNodes = useSyncExternalStore(
    subscribeToModel,
    () => model.hasPinnedNodes(),
    () => model.hasPinnedNodes()
  )

  const typeColorMapRef = useRef(new Map<string, string>())
  const getNodeColor = useCallback((rdfType?: string | null): string => {
    if (!rdfType) return '#dfe6e9'
    const existing = typeColorMapRef.current.get(rdfType)
    if (existing) return existing
    const color = `hsl(${Math.floor(Math.random() * 360)}, 70%, 60%)`
    typeColorMapRef.current.set(rdfType, color)
    return color
  }, [])

  const fitGraphToView = useCallback(() => {
    if (!svgRef.current || !zoomRef.current) return

    const transform = model.fit(widthRef.current, heightRef.current)
    if (!transform) return

    const svg = d3.select(svgRef.current)

    const { scale, centerX, centerY } = transform
    const zoomTransform = d3.zoomIdentity
      .translate(widthRef.current / 2, heightRef.current / 2)
      .scale(scale)
      .translate(-centerX, -centerY)

    svg
      .transition()
      .duration(200)
      .call(zoomRef.current.transform, zoomTransform)
  }, [model])

  const rotateGraph = useCallback(
    (clockwise: boolean) => {
      model.rotate(
        clockwise ? 45 : -45,
        widthRef.current / 2,
        heightRef.current / 2,
        {
          onFrame: () => {
            renderPositionsRef.current?.()
            if (simulationRef.current) {
              simulationRef.current.alpha(0.005).restart()
            }
          },
          onDone: () => {
            if (simulationRef.current) {
              simulationRef.current.alpha(0.1).restart()
            }
          }
        }
      )
    },
    [model]
  )

  const loadInitialData = useCallback(
    async (uri: string) => {
      if (!uri) return

      try {
        setError(null)
        graphFittedRef.current = false

        const mainNode = await model.load(uri, linksLimit)

        if (mainNode && autoSelectNode) {
          setSelectedNode(mainNode)
          setShowInfoPanel(true)
        }
      } catch (err) {
        setError("Couldn't load the graph. Check the URI and try again.")
        console.error(err)
      }
    },
    [model, linksLimit, autoSelectNode]
  )

  const handleNodeClick = useCallback((node: Node) => {
    setSelectedNode(node)
    setShowInfoPanel(true)
  }, [])

  const expandNode = useCallback(
    async (node: Node) => {
      setError(null)

      try {
        await model.expand(node, linksLimit)
      } catch (err) {
        console.error('Error expanding node:', err)
        setError("Couldn't load this node's connections.")
      }
    },
    [model, linksLimit]
  )

  const handleNodeDblClick = useCallback(
    (node: Node) => {
      void expandNode(node)
    },
    [expandNode]
  )

  const removeNode = useCallback(
    (node: Node) => {
      const removedIds = model.remove(node)

      if (selectedNode && removedIds.has(selectedNode.id)) {
        setSelectedNode(null)
        setShowInfoPanel(false)
      }
    },
    [model, selectedNode]
  )

  const handleLinksLimitChange = useCallback((delta: number) => {
    setLinksLimit((prev) => Math.max(1, Math.min(1000, prev + delta)))
  }, [])

  useEffect(() => {
    if (initialUri) {
      void loadInitialData(initialUri)
    }
  }, [initialUri, loadInitialData])

  useEffect(() => {
    if (!containerRef.current) return

    widthRef.current = containerRef.current.clientWidth
    heightRef.current = containerRef.current.clientHeight

    const resizeObserver = new ResizeObserver((entries) => {
      if (!entries[0] || !containerRef.current) return

      const newWidth = containerRef.current.clientWidth
      const newHeight = containerRef.current.clientHeight

      requestAnimationFrame(() => {
        widthRef.current = newWidth
        heightRef.current = newHeight

        if (simulationRef.current) {
          simulationRef.current
            .force('center', d3.forceCenter(newWidth / 2, newHeight / 2))
            .alpha(0.3)
            .restart()
        }
      })
    })

    resizeObserver.observe(containerRef.current)

    return () => resizeObserver.disconnect()
  }, [])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowInfoPanel(false)
        setSelectedNode(null)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  useEffect(() => {
    const rebuildScene = () => {
      if (!svgRef.current) return

      if (clickTimerRef.current) clearTimeout(clickTimerRef.current)
      if (simulationRef.current) simulationRef.current.stop()
      renderPositionsRef.current = null

      const svg = d3.select(svgRef.current)
      const currentTransform = zoomRef.current
        ? d3.zoomTransform(svg.node() as Element)
        : d3.zoomIdentity

      svg.selectAll('*').remove()

      const g = svg
        .append('g')
        .attr('class', 'nodes-container')
        .style('user-select', 'none')

      svg
        .append('defs')
        .selectAll('marker')
        .data(['end'])
        .enter()
        .append('marker')
        .attr('id', 'arrow')
        .attr('viewBox', '0 -5 10 10')
        .attr('refX', 25)
        .attr('refY', 0)
        .attr('markerWidth', 6)
        .attr('markerHeight', 6)
        .attr('orient', 'auto')
        .append('path')
        .attr('d', 'M0,-5L10,0L0,5')
        .attr('fill', '#999')

      const zoom = d3
        .zoom<SVGSVGElement, unknown>()
        .scaleExtent([0.1, 10])
        .on('zoom', (event) => {
          g.attr('transform', event.transform.toString())
        })

      zoomRef.current = zoom
      svg.call(zoom).on('dblclick.zoom', null)

      svg.call(zoom.transform, currentTransform)

      const graph = model.getGraph()
      if (graph.nodes.length === 0) {
        return
      }

      const nodeById = new Map(graph.nodes.map((node) => [node.id, node]))

      const links = graph.links.map((link) => ({
        ...link,
        source:
          typeof link.source === 'string'
            ? nodeById.get(link.source) || link.source
            : link.source,
        target:
          typeof link.target === 'string'
            ? nodeById.get(link.target) || link.target
            : link.target
      }))

      simulationRef.current = d3
        .forceSimulation<Node, Link>(graph.nodes)
        .force(
          'link',
          d3
            .forceLink<Node, Link>(links)
            .id((d) => d.id)
            .distance(100)
        )
        .force('charge', d3.forceManyBody().strength(-300))
        .force(
          'center',
          d3.forceCenter(widthRef.current / 2, heightRef.current / 2)
        )
        .force(
          'collide',
          d3
            .forceCollide<Node>()
            .radius((d) => d.size + 10)
            .strength(0.7)
        )
        .on('tick', tick)

      const linkGroup = g
        .append('g')
        .attr('class', 'links')
        .selectAll('g')
        .data(links)
        .enter()
        .append('g')
        .attr('class', 'link-wrapper')

      const link = linkGroup
        .append('line')
        .attr('class', 'link')
        .attr('stroke', '#999')
        .attr('stroke-width', 1)
        .attr('marker-end', 'url(#arrow)')

      const linkText = linkGroup
        .append('text')
        .attr('class', 'predicate')
        .attr('dy', '-0.5em')
        .attr('text-anchor', 'middle')
        .style('font-size', '10px')
        .style('fill', '#666')
        .style('display', showLinksText ? 'block' : 'none')
        .text((d) => shortenUri(d.predicate))

      const nodeGroup = g
        .append('g')
        .attr('class', 'nodes')
        .selectAll('g')
        .data(graph.nodes)
        .enter()
        .append('g')
        .attr('class', 'node-wrapper')
        .attr('id', (d) => d.id)

      const node = nodeGroup
        .append('circle')
        .attr('class', 'node')
        .attr('r', (d) => d.size)
        .attr('fill', (d) => getNodeColor(d.rdfType))
        .call(
          d3
            .drag<SVGCircleElement, Node>()
            .on('start', dragstarted)
            .on('drag', dragged)
            .on('end', dragended)
        )

      nodeGroup
        .filter((d) => Boolean(d.isLoading))
        .append('circle')
        .attr('class', 'loading-indicator')
        .attr('r', (d) => d.size * 1.1)
        .attr('fill', 'none')
        .attr('stroke', '#3498db')
        .attr('stroke-width', 2)
        .attr('stroke-dasharray', '6,3')
        .style('animation', 'dash 1.5s linear infinite')

      nodeGroup
        .append('text')
        .attr('class', 'node-label')
        .attr('dy', 4)
        .attr('text-anchor', 'middle')
        .style('font-size', (d) => `${Math.min((2 * d.size) / 3, 12)}px`)
        .style('pointer-events', 'none')
        .text((d) =>
          d.label.length > 20 ? `${d.label.substring(0, 17)}…` : d.label
        )

      node.on('click', (event, d) => {
        event.stopPropagation()

        if (clickTimerRef.current) {
          clearTimeout(clickTimerRef.current)
          clickTimerRef.current = null
        }

        clickTimerRef.current = setTimeout(() => {
          handleNodeClick(d)
          clickTimerRef.current = null
        }, 250)
      })

      node.on('dblclick', (event, d) => {
        event.stopPropagation()

        if (clickTimerRef.current) {
          clearTimeout(clickTimerRef.current)
          clickTimerRef.current = null
        }

        handleNodeDblClick(d)
      })

      node.on('contextmenu', (event, d) => {
        event.preventDefault()
        model.togglePin(d)
      })

      svg.on('click', () => {
        if (clickTimerRef.current) {
          clearTimeout(clickTimerRef.current)
          clickTimerRef.current = null
        }

        setSelectedNode(null)
        setShowInfoPanel(false)
      })

      const renderPositions = () => {
        link
          .attr('x1', (d) =>
            typeof d.source === 'object' ? d.source.x || 0 : 0
          )
          .attr('y1', (d) =>
            typeof d.source === 'object' ? d.source.y || 0 : 0
          )
          .attr('x2', (d) =>
            typeof d.target === 'object' ? d.target.x || 0 : 0
          )
          .attr('y2', (d) =>
            typeof d.target === 'object' ? d.target.y || 0 : 0
          )

        linkText
          .attr('x', (d) => {
            const sourceX = typeof d.source === 'object' ? d.source.x || 0 : 0
            const targetX = typeof d.target === 'object' ? d.target.x || 0 : 0
            return (sourceX + targetX) / 2
          })
          .attr('y', (d) => {
            const sourceY = typeof d.source === 'object' ? d.source.y || 0 : 0
            const targetY = typeof d.target === 'object' ? d.target.y || 0 : 0
            return (sourceY + targetY) / 2
          })
          .attr('transform', (d) => {
            if (typeof d.source !== 'object' || typeof d.target !== 'object')
              return ''

            const sourceX = d.source.x || 0
            const sourceY = d.source.y || 0
            const targetX = d.target.x || 0
            const targetY = d.target.y || 0

            const angle =
              (Math.atan2(targetY - sourceY, targetX - sourceX) * 180) / Math.PI
            const textX = (sourceX + targetX) / 2
            const textY = (sourceY + targetY) / 2

            return `rotate(${
              angle <= 90 && angle >= -90 ? angle : angle + 180
            }, ${textX}, ${textY})`
          })

        nodeGroup
          .selectAll<SVGCircleElement, Node>('circle')
          .attr('cx', (d) => d.x || 0)
          .attr('cy', (d) => d.y || 0)

        nodeGroup
          .selectAll<SVGTextElement, Node>('text')
          .attr('x', (d) => d.x || 0)
          .attr('y', (d) => d.y || 0)
      }

      renderPositionsRef.current = renderPositions

      let tickCount = 0
      function tick() {
        renderPositions()

        if (!graphFittedRef.current && tickCount++ === 3) {
          requestAnimationFrame(() => fitGraphToView())
          graphFittedRef.current = true
        }
      }

      function dragstarted(
        event: d3.D3DragEvent<SVGCircleElement, Node, Node>,
        d: Node
      ) {
        if (!event.active && simulationRef.current)
          simulationRef.current.alphaTarget(0.3).restart()
        d.fx = d.x
        d.fy = d.y
      }

      function dragged(
        event: d3.D3DragEvent<SVGCircleElement, Node, Node>,
        d: Node
      ) {
        d.fx = event.x
        d.fy = event.y
        if (!d.fixed) {
          d.fixed = true
          model.noteDragPin()
        }
      }

      function dragended(
        event: d3.D3DragEvent<SVGCircleElement, Node, Node>,
        d: Node
      ) {
        if (!event.active && simulationRef.current)
          simulationRef.current.alphaTarget(0)
        if (!d.fixed) {
          d.fx = null
          d.fy = null
        }
      }
    }

    rebuildSceneRef.current = rebuildScene
    rebuildScene()

    return () => {
      rebuildSceneRef.current = null
      if (clickTimerRef.current) clearTimeout(clickTimerRef.current)
      if (simulationRef.current) simulationRef.current.stop()
    }
  }, [
    model,
    showLinksText,
    getNodeColor,
    handleNodeClick,
    handleNodeDblClick,
    fitGraphToView
  ])

  useEffect(() => {
    const unsubscribe = model.subscribe((event) => {
      if (event === 'graph') {
        rebuildSceneRef.current?.()
      }
    })

    return unsubscribe
  }, [model])

  return (
    <div className="relative h-full w-full">
      {error && (
        <div className="absolute top-4 right-4 z-20 max-w-md">
          <Card className="overflow-hidden border-red-300 bg-red-50 shadow-md">
            <div className="flex items-start gap-3 p-4">
              <div className="mt-0.5 text-red-600">
                <XCircleIcon className="size-5" />
              </div>
              <div className="flex-1">
                <p className="text-sm font-medium text-red-800">{error}</p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="h-6 w-6 p-0 text-red-600 hover:bg-red-100 hover:text-red-800"
                onClick={() => setError(null)}
              >
                <XIcon />
              </Button>
            </div>
          </Card>
        </div>
      )}

      <div className="absolute top-4 left-4 z-10 flex flex-col gap-2">
        <Card className="flex w-72 flex-col gap-2 p-2">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">
              Link limit: {linksLimit}
            </span>
            <div className="flex gap-1">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6"
                    onClick={() => handleLinksLimitChange(-1)}
                  >
                    <MinusIcon />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Decrease limit</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6"
                    onClick={() => handleLinksLimitChange(1)}
                  >
                    <PlusIcon />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Increase limit</TooltipContent>
              </Tooltip>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Input
              type="checkbox"
              id="showLinksText"
              className="h-4 w-4"
              checked={showLinksText}
              onChange={() => setShowLinksText(!showLinksText)}
            />
            <label htmlFor="showLinksText" className="text-sm">
              Show predicate labels
            </label>
          </div>

          <div className="flex gap-1">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1"
                  onClick={() => rotateGraph(false)}
                >
                  <RotateCcwIcon />
                  <span>Rotate</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                Rotate the graph counter-clockwise
              </TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1"
                  onClick={() => rotateGraph(true)}
                >
                  <RotateCwIcon />
                  <span>Rotate</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent>Rotate the graph clockwise</TooltipContent>
            </Tooltip>
          </div>

          <div className="flex gap-1">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => model.togglePinAll()}
                  className="flex-1"
                >
                  {hasPinnedNodes ? <UnlinkIcon /> : <LinkIcon />}
                  <span>{hasPinnedNodes ? 'Unpin all' : 'Pin all'}</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">
                {hasPinnedNodes ? 'Unpin all nodes' : 'Pin all nodes'}
              </TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={fitGraphToView}
                  className="flex-1"
                >
                  <MaximizeIcon />
                  <span>Fit graph</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">
                Center and zoom graph to fit all nodes
              </TooltipContent>
            </Tooltip>
          </div>
        </Card>
      </div>

      {showInfoPanel && selectedNode && (
        <NodeInfoPanel
          node={selectedNode}
          onClose={() => setShowInfoPanel(false)}
          onExpand={() => void expandNode(selectedNode)}
          onRemove={() => removeNode(selectedNode)}
        />
      )}

      <div className="h-full w-full" ref={containerRef}>
        {hasNodes && (
          <svg
            ref={svgRef}
            className="h-full max-h-full w-full max-w-full bg-white"
            style={{ display: 'block' }}
          >
            <title>RDF graph</title>
            <rect width="100%" height="100%" fill="none" pointerEvents="all" />
          </svg>
        )}
      </div>
    </div>
  )
}
