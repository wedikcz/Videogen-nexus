import { useMemo, useState } from 'react';
import {
  Box,
  GitBranch,
  History,
  Lock,
  MapPin,
  Network,
  Sparkles,
  User,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { WorldMemoryEntry } from '../engines/worldMemory';
import {
  buildWorldMemoryGraph,
  GRAPH_HEIGHT,
  GRAPH_WIDTH,
  type MemoryGraphCategory,
  type MemoryGraphNode,
} from '../engines/worldMemoryGraph';
import { CHRONOS_SEED_CHARACTERS, CHRONOS_SEED_WORLDS } from '../data/chronosSeed';
import type { StudioProject } from '../types/studio';

interface WorldMemoryGraphViewProps {
  entries: WorldMemoryEntry[];
  activeProject?: StudioProject;
  onToggleLock?: (id: string) => void;
  onEvolve?: (id: string, note: string) => Promise<void> | void;
}

const CATEGORY_META: Record<
  MemoryGraphCategory,
  {
    label: string;
    fillClass: string;
    strokeHex: string;
    badgeBg: string;
  }
> = {
  character: {
    label: 'Postavy & Rysy',
    fillClass: 'text-blue-600 dark:text-blue-400',
    strokeHex: '#3B82F6',
    badgeBg: 'bg-blue-500/15 text-blue-700 dark:text-blue-300',
  },
  lore: {
    label: 'Lokace & Lore',
    fillClass: 'text-emerald-600 dark:text-emerald-400',
    strokeHex: '#10B981',
    badgeBg: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  },
  object_prop: {
    label: 'Rekvizity',
    fillClass: 'text-amber-600 dark:text-amber-400',
    strokeHex: '#F59E0B',
    badgeBg: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  },
  narrative_history: {
    label: 'Narativní historie',
    fillClass: 'text-indigo-600 dark:text-indigo-400',
    strokeHex: '#818CF8',
    badgeBg: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300',
  },
};

export function WorldMemoryGraphView({
  entries,
  activeProject,
  onToggleLock,
  onEvolve,
}: WorldMemoryGraphViewProps) {
  const [categoryFilter, setCategoryFilter] = useState<MemoryGraphCategory | 'all'>('all');
  const [minSimilarity, setMinSimilarity] = useState(0.14);
  const [selectedNodeId, setSelectedNodeId] = useState<string>('');
  const [zoom, setZoom] = useState(1);
  const [noteDraft, setNoteDraft] = useState('');

  const graph = useMemo(
    () =>
      buildWorldMemoryGraph({
        entries,
        characters: CHRONOS_SEED_CHARACTERS,
        worlds: CHRONOS_SEED_WORLDS,
        activeProject,
        minSimilarity,
        categoryFilter,
      }),
    [entries, activeProject, minSimilarity, categoryFilter]
  );

  const selectedNode: MemoryGraphNode | undefined = useMemo(() => {
    if (selectedNodeId) {
      const found = graph.nodes.find((n) => n.id === selectedNodeId);
      if (found) return found;
    }
    return graph.nodes[0];
  }, [graph.nodes, selectedNodeId]);

  const connectedEdges = useMemo(() => {
    if (!selectedNode) return [];
    return graph.edges.filter(
      (e) => e.sourceId === selectedNode.id || e.targetId === selectedNode.id
    );
  }, [graph.edges, selectedNode]);

  const connectedNodeIds = useMemo(() => {
    const set = new Set<string>();
    if (selectedNode) set.add(selectedNode.id);
    for (const e of connectedEdges) {
      set.add(e.sourceId);
      set.add(e.targetId);
    }
    return set;
  }, [connectedEdges, selectedNode]);

  const neighborNodes = useMemo(() => {
    if (!selectedNode) return [];
    const byId = new Map(graph.nodes.map((n) => [n.id, n]));
    return connectedEdges
      .map((edge) => {
        const otherId = edge.sourceId === selectedNode.id ? edge.targetId : edge.sourceId;
        const node = byId.get(otherId);
        return node ? { node, edge } : null;
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .sort((a, b) => b.edge.similarity - a.edge.similarity);
  }, [connectedEdges, graph.nodes, selectedNode]);

  const nodeById = useMemo(
    () => new Map(graph.nodes.map((n) => [n.id, n])),
    [graph.nodes]
  );

  return (
    <section
      data-testid="world-memory-graph"
      className="space-y-4 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#121622] p-5"
    >
      {/* Controls & Legend Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-white/[0.06] pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-mono text-indigo-600 dark:text-indigo-400">
            <Network className="h-4 w-4" aria-hidden="true" />
            <span>VEKTOROVÝ GRAF VZTAHŮ WORLD MEMORY ({graph.stats.totalNodes} uzlů · {graph.stats.totalEdges} vazeb)</span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Vazby jsou vypočteny přímo z kosinusové podobnosti 256d/1536d vektorů postav, lokací, rekvizit a narativní historie.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <label className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300">
            <span className="font-mono text-[11px]">Práh shody: {Math.round(minSimilarity * 100)}%</span>
            <input
              type="range"
              min={0.08}
              max={0.5}
              step={0.02}
              value={minSimilarity}
              onChange={(e) => setMinSimilarity(Number(e.target.value))}
              aria-label="Minimální kosinusová podobnost vazeb"
              className="w-24 accent-indigo-600 cursor-pointer"
            />
          </label>

          <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] p-0.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.15).toFixed(2))))}
              aria-label="Oddálit graf"
              className="rounded-md p-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-900"
            >
              <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <span className="px-2 font-mono text-[11px] tabular-nums text-slate-700 dark:text-slate-200">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.45, Number((z + 0.15).toFixed(2))))}
              aria-label="Přiblížit graf"
              className="rounded-md p-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-900"
            >
              <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Category Filter Strip */}
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <button
          type="button"
          onClick={() => setCategoryFilter('all')}
          className={`rounded-lg px-2.5 py-1 font-medium transition-colors ${
            categoryFilter === 'all'
              ? 'bg-indigo-600 text-white'
              : 'border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-indigo-500/40'
          }`}
        >
          Všechny uzly ({entries.length})
        </button>
        {(Object.keys(CATEGORY_META) as MemoryGraphCategory[]).map((cat) => {
          const meta = CATEGORY_META[cat];
          const active = categoryFilter === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-medium transition-colors ${
                active
                  ? 'bg-indigo-600 text-white'
                  : 'border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-indigo-500/40'
              }`}
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: meta.strokeHex }}
                aria-hidden="true"
              />
              <span>{meta.label}</span>
            </button>
          );
        })}
      </div>

      {/* Main Split: Interactive SVG Graph (Left) + Node Inspector (Right) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
        <div className="lg:col-span-8 overflow-auto rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] studio-scroll">
          {graph.nodes.length === 0 ? (
            <div className="flex h-[420px] items-center justify-center text-xs text-slate-500">
              Pro zvolený filtr nejsou v paměti žádné uzly k zobrazení.
            </div>
          ) : (
            <svg
              viewBox={`0 0 ${GRAPH_WIDTH} ${GRAPH_HEIGHT}`}
              style={{ width: `${zoom * 100}%`, minWidth: '640px' }}
              className="h-auto block select-none"
              role="img"
              aria-label="Interaktivní uzlový graf vztahů World Memory"
            >
              {/* Subtle Blueprint Grid */}
              <defs>
                <pattern id="wm-grid" width="40" height="40" patternUnits="userSpaceOnUse">
                  <path
                    d="M 40 0 L 0 0 0 40"
                    fill="none"
                    stroke="currentColor"
                    strokeOpacity="0.06"
                    strokeWidth="1"
                  />
                </pattern>
              </defs>
              <rect width={GRAPH_WIDTH} height={GRAPH_HEIGHT} fill="url(#wm-grid)" className="text-slate-500" />

              {/* Semantic Vector Edges */}
              {(() => {
                const topHighlightedEdgeIds = new Set(
                  selectedNode
                    ? graph.edges
                        .filter(
                          (e) => e.sourceId === selectedNode.id || e.targetId === selectedNode.id
                        )
                        .sort((a, b) => b.similarity - a.similarity)
                        .slice(0, 4)
                        .map((e) => e.id)
                    : []
                );
                return graph.edges.map((edge) => {
                  const src = nodeById.get(edge.sourceId);
                  const tgt = nodeById.get(edge.targetId);
                  if (!src || !tgt) return null;

                  const isHighlighted =
                    selectedNode &&
                    (edge.sourceId === selectedNode.id || edge.targetId === selectedNode.id);
                  const showLabel = topHighlightedEdgeIds.has(edge.id);
                  const opacity = selectedNode ? (isHighlighted ? 0.9 : 0.16) : 0.45;
                  const strokeColor =
                    edge.kind === 'narrative_flow'
                      ? '#818CF8'
                      : edge.kind === 'canon_anchor'
                        ? '#F59E0B'
                        : '#64748B';

                  const mx = (src.x + tgt.x) / 2;
                  const my = (src.y + tgt.y) / 2;

                  return (
                    <g key={edge.id} style={{ opacity }}>
                      <line
                        x1={src.x}
                        y1={src.y}
                        x2={tgt.x}
                        y2={tgt.y}
                        stroke={strokeColor}
                        strokeWidth={isHighlighted ? 2.4 : 1.3}
                        strokeDasharray={edge.kind === 'narrative_flow' ? '5 4' : undefined}
                      />
                      {showLabel && (
                        <g transform={`translate(${mx}, ${my})`}>
                          <rect
                            x={-30}
                            y={-10}
                            width={60}
                            height={16}
                            rx={4}
                            className="fill-white/95 dark:fill-[#0B0E14]/95 stroke-slate-300 dark:stroke-white/15"
                            strokeWidth={0.8}
                          />
                          <text
                            y={2}
                            textAnchor="middle"
                            className="fill-slate-800 dark:fill-slate-100 font-mono text-[9.5px] font-semibold"
                          >
                            {edge.label}
                          </text>
                        </g>
                      )}
                    </g>
                  );
                });
              })()}

              {/* Memory Nodes */}
              {graph.nodes.map((node) => {
                const meta = CATEGORY_META[node.category];
                const isSelected = selectedNode?.id === node.id;
                const isNeighbor = connectedNodeIds.has(node.id);
                const dimmed = Boolean(selectedNode && !isNeighbor);
                const shortTitle =
                  node.title.length > 22 ? `${node.title.slice(0, 21)}…` : node.title;

                return (
                  <g
                    key={node.id}
                    data-testid={`graph-node-${node.id}`}
                    transform={`translate(${node.x}, ${node.y})`}
                    onClick={() => setSelectedNodeId(node.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedNodeId(node.id);
                      }
                    }}
                    role="button"
                    tabIndex={0}
                    aria-label={`Vybrat uzel ${node.title}`}
                    aria-pressed={isSelected}
                    className="cursor-pointer focus:outline-none"
                    style={{ opacity: dimmed ? 0.35 : 1 }}
                  >
                    {isSelected && (
                      <circle
                        r={node.radius + 7}
                        fill="none"
                        stroke={meta.strokeHex}
                        strokeWidth={2}
                        strokeOpacity={0.65}
                      />
                    )}
                    <circle
                      r={node.radius}
                      fill={meta.strokeHex}
                      fillOpacity={isSelected ? 0.28 : 0.16}
                      stroke={meta.strokeHex}
                      strokeWidth={isSelected ? 2.6 : 1.6}
                    />
                    {/* Center glyph indicator */}
                    <text
                      y={4}
                      textAnchor="middle"
                      fill={meta.strokeHex}
                      className="font-mono text-[11px] font-bold pointer-events-none"
                    >
                      {node.category === 'character'
                        ? 'CHR'
                        : node.category === 'lore'
                          ? 'LOR'
                          : node.category === 'object_prop'
                            ? 'PRP'
                            : 'ARC'}
                    </text>

                    {node.canonLocked && (
                      <circle
                        cx={node.radius * 0.7}
                        cy={-node.radius * 0.7}
                        r={5}
                        fill="#10B981"
                      />
                    )}

                    <text
                      y={node.radius + 14}
                      textAnchor="middle"
                      className="fill-slate-800 dark:fill-slate-200 font-sans text-[11px] font-semibold pointer-events-none"
                    >
                      {shortTitle}
                    </text>
                  </g>
                );
              })}
            </svg>
          )}
        </div>

        {/* Selected Node Details & Trait / Lore / Narrative History Inspector */}
        <aside
          data-testid="graph-node-inspector"
          className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] p-4 space-y-4 text-xs"
        >
          {!selectedNode ? (
            <div className="text-slate-500">Vyberte libovolný uzel v grafu pro detailní inspekci.</div>
          ) : (
            <>
              <div className="space-y-1.5 border-b border-slate-200 dark:border-white/[0.06] pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-mono text-[10px] font-semibold ${
                      CATEGORY_META[selectedNode.category].badgeBg
                    }`}
                  >
                    {selectedNode.category === 'character' && <User className="h-3 w-3" aria-hidden="true" />}
                    {selectedNode.category === 'lore' && <MapPin className="h-3 w-3" aria-hidden="true" />}
                    {selectedNode.category === 'object_prop' && <Box className="h-3 w-3" aria-hidden="true" />}
                    {selectedNode.category === 'narrative_history' && (
                      <GitBranch className="h-3 w-3" aria-hidden="true" />
                    )}
                    <span>{CATEGORY_META[selectedNode.category].label}</span>
                  </span>

                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    Váha {Math.round(selectedNode.importanceWeight * 100)}% · {selectedNode.degree} vazeb
                  </span>
                </div>

                <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-50">
                  {selectedNode.title}
                </h3>
                <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  {selectedNode.entityId} · {selectedNode.canonLocked ? 'Kánon uzamčen' : 'Dynamický uzel'}
                </div>
              </div>

              <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                {selectedNode.summary}
              </p>

              {/* Character Traits */}
              {selectedNode.traits.length > 0 && (
                <div className="space-y-1.5">
                  <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-blue-500" aria-hidden="true" />
                    <span>Rysy postavy (Character Traits)</span>
                  </div>
                  <ul className="space-y-1 text-[11px] text-slate-700 dark:text-slate-300 list-disc pl-4">
                    {selectedNode.traits.map((trait, idx) => (
                      <li key={idx}>{trait}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Location Lore Refs */}
              {selectedNode.locationRefs.length > 0 && (
                <div className="space-y-1">
                  <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                    <span>Propojené lokace světa</span>
                  </div>
                  <div className="text-[11px] text-emerald-700 dark:text-emerald-300 font-mono">
                    {selectedNode.locationRefs.join(' · ')}
                  </div>
                </div>
              )}

              {/* Vector Nearest Neighbors */}
              <div className="space-y-1.5">
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  Vektorově nejbližší uzly ({neighborNodes.length})
                </div>
                {neighborNodes.length === 0 ? (
                  <div className="text-[11px] text-slate-500">
                    Zatím žádné vazby nad nastaveným prahem shody.
                  </div>
                ) : (
                  <div className="space-y-1 max-h-36 overflow-y-auto studio-scroll pr-1">
                    {neighborNodes.slice(0, 6).map(({ node, edge }) => (
                      <button
                        key={edge.id}
                        type="button"
                        onClick={() => setSelectedNodeId(node.id)}
                        className="w-full flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#131822] px-2.5 py-1.5 text-left hover:border-indigo-500/40 transition-colors"
                      >
                        <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                          {node.title}
                        </span>
                        <span className="font-mono text-[10px] text-indigo-600 dark:text-indigo-400 shrink-0 tabular-nums">
                          {edge.similarity > 0 ? `${Math.round(edge.similarity * 100)}%` : edge.label}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Narrative & Evolution History */}
              <div className="space-y-1.5">
                <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <History className="h-3.5 w-3.5 text-indigo-500" aria-hidden="true" />
                  <span>Narativní historie a evoluce ({selectedNode.evolutionHistory.length})</span>
                </div>
                <div className="space-y-1 max-h-32 overflow-y-auto studio-scroll pr-1">
                  {selectedNode.evolutionHistory.map((ev, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-slate-200 dark:border-white/[0.06] bg-white dark:bg-[#131822] px-2.5 py-1.5 text-[11px]"
                    >
                      <div className="text-slate-800 dark:text-slate-200">{ev.note}</div>
                      <div className="mt-0.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                        {new Date(ev.timestamp).toLocaleDateString('cs-CZ')} · Δ{' '}
                        {ev.confidenceDelta >= 0 ? `+${ev.confidenceDelta}` : ev.confidenceDelta}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Quick Canon & Evolution Controls */}
              <div className="space-y-2 border-t border-slate-200 dark:border-white/[0.06] pt-3">
                {onEvolve && (
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={noteDraft}
                      onChange={(e) => setNoteDraft(e.target.value)}
                      placeholder="Nová událost do historie uzlu…"
                      aria-label="Nová evoluční poznámka"
                      className="flex-1 min-w-0 rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-[#131822] px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      disabled={!noteDraft.trim()}
                      onClick={() => {
                        const val = noteDraft.trim();
                        if (!val) return;
                        setNoteDraft('');
                        void onEvolve(selectedNode.entryId, val);
                      }}
                      className="rounded-lg bg-indigo-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                    >
                      Přidat
                    </button>
                  </div>
                )}

                {onToggleLock && (
                  <button
                    type="button"
                    onClick={() => onToggleLock(selectedNode.entryId)}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-[#131822] py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-indigo-500/40"
                  >
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{selectedNode.canonLocked ? 'Odemknout kánon' : 'Uzamknout jako kánon'}</span>
                  </button>
                )}
              </div>
            </>
          )}
        </aside>
      </div>
    </section>
  );
}
