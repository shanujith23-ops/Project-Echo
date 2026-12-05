import React, { useEffect, useMemo, useState } from 'react';
import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  type SimulationLinkDatum,
  type SimulationNodeDatum,
} from 'd3-force';
import { Eye, Network, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { apiRequest } from '../lib/api';

interface GraphNode {
  id: string;
  label: string;
  nodeType: 'Project' | 'Decision' | 'Problem' | 'Solution' | 'Person' | 'Document' | 'Outcome';
  project: string;
  summary: string;
  sourceDocId?: string;
  sourceDocTitle?: string;
  version?: number;
}

interface GraphEdge {
  id: string;
  source: string;
  target: string;
  label: string;
}

interface PositionedNode extends GraphNode, SimulationNodeDatum {
  x: number;
  y: number;
}

interface PositionedLink extends SimulationLinkDatum<PositionedNode> {
  id: string;
  label: string;
}

const NODE_COLORS: Record<GraphNode['nodeType'], string> = {
  Project: '#8B5CF6',
  Decision: '#22D3EE',
  Problem: '#EF4444',
  Solution: '#10B981',
  Person: '#F59E0B',
  Document: '#64748B',
  Outcome: '#EC4899',
};

interface KnowledgeGraphViewProps {
  workspaceId: string;
  onOpenDocument: (docId: string) => void;
}

export const KnowledgeGraphView: React.FC<KnowledgeGraphViewProps> = ({
  workspaceId,
  onOpenDocument,
}) => {
  const [rawNodes, setRawNodes] = useState<GraphNode[]>([]);
  const [rawEdges, setRawEdges] = useState<GraphEdge[]>([]);
  const [projects, setProjects] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  const [projectFilter, setProjectFilter] = useState('All');
  const [typeFilter, setTypeFilter] = useState<'All' | GraphNode['nodeType']>('All');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [draggingPan, setDraggingPan] = useState<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  useEffect(() => {
    setLoading(true);
    apiRequest<{ nodes: GraphNode[]; edges: GraphEdge[]; projects: string[] }>('/api/graph')
      .then((res) => {
        setRawNodes(res.nodes);
        setRawEdges(res.edges);
        setProjects(res.projects);
        setSelectedNodeId(res.nodes[0]?.id || null);
      })
      .finally(() => setLoading(false));
  }, [workspaceId]);

  const { nodes, links } = useMemo(() => {
    const filteredNodes = rawNodes.filter((n) => {
      const pOk = projectFilter === 'All' || n.project === projectFilter;
      const tOk = typeFilter === 'All' || n.nodeType === typeFilter;
      return pOk && tOk;
    });
    const nodeSet = new Set(filteredNodes.map((n) => n.id));
    const filteredEdges = rawEdges.filter((e) => nodeSet.has(e.source) && nodeSet.has(e.target));

    const simNodes: PositionedNode[] = filteredNodes.map((n, idx) => ({
      ...n,
      x: 420 + Math.cos(idx * 0.7) * 140,
      y: 260 + Math.sin(idx * 0.7) * 140,
    }));

    const simLinks: PositionedLink[] = filteredEdges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      label: e.label,
    }));

    if (simNodes.length > 0) {
      const simulation = forceSimulation<PositionedNode>(simNodes)
        .force(
          'link',
          forceLink<PositionedNode, PositionedLink>(simLinks)
            .id((d) => d.id)
            .distance(105)
        )
        .force('charge', forceManyBody().strength(-240))
        .force('center', forceCenter(440, 270))
        .force('collide', forceCollide(28))
        .stop();

      for (let i = 0; i < 160; i++) simulation.tick();
    }

    return { nodes: simNodes, links: simLinks };
  }, [rawNodes, rawEdges, projectFilter, typeFilter]);

  const selectedNode = nodes.find((n) => n.id === selectedNodeId) || null;
  const connectedEdges = useMemo(() => {
    if (!selectedNode) return [];
    return rawEdges.filter((e) => e.source === selectedNode.id || e.target === selectedNode.id);
  }, [rawEdges, selectedNode]);

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-100">
            Organizational Knowledge Graph
          </h2>
          <p className="text-xs text-slate-400">
            Edges reflect only extracted organizational facts, document links, and version chains.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            className="rounded-lg border border-slate-700 bg-[#0E1322] px-3 py-1.5 text-xs text-slate-200"
          >
            <option value="All">All Projects</option>
            {projects.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as typeof typeFilter)}
            className="rounded-lg border border-slate-700 bg-[#0E1322] px-3 py-1.5 text-xs text-slate-200"
          >
            <option value="All">All Node Types</option>
            {Object.keys(NODE_COLORS).map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
        {(Object.entries(NODE_COLORS) as Array<[GraphNode['nodeType'], string]>).map(([type, color]) => (
          <span key={type} className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} />
            {type}
          </span>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Interactive Canvas (8 cols) */}
        <div className="lg:col-span-8 relative h-[540px] rounded-xl border border-slate-800 bg-[#080B14] overflow-hidden">
          <div className="absolute top-3 right-3 z-10 flex items-center gap-1 rounded-lg border border-slate-800 bg-[#0E1322]/90 p-1">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.2, z + 0.2))}
              className="p-1.5 text-slate-300 hover:bg-slate-800 rounded cursor-pointer"
              aria-label="Zoom in"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.45, z - 0.2))}
              className="p-1.5 text-slate-300 hover:bg-slate-800 rounded cursor-pointer"
              aria-label="Zoom out"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              className="p-1.5 text-slate-300 hover:bg-slate-800 rounded cursor-pointer"
              aria-label="Reset view"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          </div>

          {loading ? (
            <div className="flex h-full items-center justify-center text-xs text-slate-400">
              Building graph from extracted organizational records...
            </div>
          ) : nodes.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-xs text-slate-400">
              <Network className="h-8 w-8 text-slate-600 mb-2" />
              No nodes match the current filter.
            </div>
          ) : (
            <svg
              className="h-full w-full cursor-grab active:cursor-grabbing select-none"
              viewBox="0 0 880 540"
              onMouseDown={(e) => {
                if ((e.target as HTMLElement).tagName === 'svg') {
                  setDraggingPan({
                    startX: e.clientX,
                    startY: e.clientY,
                    origX: pan.x,
                    origY: pan.y,
                  });
                }
              }}
              onMouseMove={(e) => {
                if (draggingPan) {
                  setPan({
                    x: draggingPan.origX + (e.clientX - draggingPan.startX),
                    y: draggingPan.origY + (e.clientY - draggingPan.startY),
                  });
                }
              }}
              onMouseUp={() => setDraggingPan(null)}
              onMouseLeave={() => setDraggingPan(null)}
            >
              <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
                {links.map((link) => {
                  const src = link.source as PositionedNode;
                  const tgt = link.target as PositionedNode;
                  const isHighlighted =
                    selectedNodeId &&
                    (src.id === selectedNodeId || tgt.id === selectedNodeId);
                  return (
                    <g key={link.id}>
                      <line
                        x1={src.x}
                        y1={src.y}
                        x2={tgt.x}
                        y2={tgt.y}
                        stroke={isHighlighted ? '#22D3EE' : 'rgba(148, 163, 184, 0.22)'}
                        strokeWidth={isHighlighted ? 1.8 : 1}
                      />
                      {isHighlighted && (
                        <text
                          x={(src.x + tgt.x) / 2}
                          y={(src.y + tgt.y) / 2 - 4}
                          fill="#94A3B8"
                          fontSize="9"
                          textAnchor="middle"
                        >
                          {link.label}
                        </text>
                      )}
                    </g>
                  );
                })}

                {nodes.map((node) => {
                  const isSelected = node.id === selectedNodeId;
                  const color = NODE_COLORS[node.nodeType];
                  const radius = node.nodeType === 'Project' ? 13 : 9;
                  return (
                    <g
                      key={node.id}
                      transform={`translate(${node.x}, ${node.y})`}
                      onClick={() => setSelectedNodeId(node.id)}
                      className="cursor-pointer"
                    >
                      {isSelected && (
                        <circle r={radius + 6} fill="none" stroke="#22D3EE" strokeWidth="1.5" opacity="0.8" />
                      )}
                      <circle
                        r={radius}
                        fill={color}
                        stroke="#080B14"
                        strokeWidth="2"
                      />
                      <text
                        y={radius + 13}
                        fill={isSelected ? '#F8FAFC' : '#CBD5E1'}
                        fontSize={isSelected ? '11' : '10'}
                        fontWeight={isSelected ? '600' : '400'}
                        textAnchor="middle"
                      >
                        {node.label.length > 26 ? `${node.label.slice(0, 24)}…` : node.label}
                      </text>
                    </g>
                  );
                })}
              </g>
            </svg>
          )}
        </div>

        {/* Node Inspector Side Panel (4 cols) */}
        <div className="lg:col-span-4 rounded-xl border border-slate-800 bg-[#0E1322] p-5 flex flex-col justify-between h-[540px] overflow-y-auto">
          {selectedNode ? (
            <div className="space-y-4">
              <div>
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span style={{ color: NODE_COLORS[selectedNode.nodeType] }} className="font-semibold">
                    {selectedNode.nodeType}
                  </span>
                  <span>{selectedNode.project}</span>
                </div>
                <h3 className="mt-1.5 text-base font-semibold text-slate-100">
                  {selectedNode.label}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-300">
                  {selectedNode.summary}
                </p>
              </div>

              {selectedNode.sourceDocId && (
                <div className="rounded-lg border border-slate-800 bg-[#080B14] p-3 text-xs">
                  <p className="text-slate-400">Source Document</p>
                  <p className="mt-0.5 font-medium text-slate-200">
                    {selectedNode.sourceDocTitle}
                  </p>
                  <button
                    type="button"
                    onClick={() => onOpenDocument(selectedNode.sourceDocId!)}
                    className="mt-2 inline-flex items-center gap-1.5 text-cyan-400 hover:underline cursor-pointer"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Inspect Source Document
                  </button>
                </div>
              )}

              <div>
                <p className="text-xs font-semibold text-slate-300">
                  Connected Records ({connectedEdges.length})
                </p>
                <div className="mt-2 space-y-2">
                  {connectedEdges.map((edge) => {
                    const otherId = edge.source === selectedNode.id ? edge.target : edge.source;
                    const other = rawNodes.find((n) => n.id === otherId);
                    if (!other) return null;
                    return (
                      <button
                        key={edge.id}
                        type="button"
                        onClick={() => setSelectedNodeId(other.id)}
                        className="w-full text-left rounded-lg border border-slate-800 bg-[#080B14] px-3 py-2 text-xs hover:border-slate-700 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center justify-between text-[11px] text-slate-400">
                          <span style={{ color: NODE_COLORS[other.nodeType] }}>{other.nodeType}</span>
                          <span className="font-mono-tabular">{edge.label}</span>
                        </div>
                        <p className="mt-0.5 font-medium text-slate-200 truncate">{other.label}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div className="flex h-full items-center justify-center text-xs text-slate-400">
              Select a node in the graph to inspect connected records and sources.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
