import {
  allSimplePaths,
  chromaticNumber,
  countColorings,
  degrees,
  greedyColoringSize,
  greedyVertexCover,
  kruskal,
  minVertexCover,
  mstSwapGaps,
  vertexCoverStats,
} from "@/lib/graph/algorithms";
import { generateGraph } from "@/lib/graph/generate";
import { findEdge, Graph, GraphEdge } from "@/lib/graph/types";

/** Minimum number of nodes on the optimal path (start + ≥2 intermediate nodes + target). */
export const MIN_PATH_NODES = 4;
const MAX_ATTEMPTS = 80;
const LABELS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** The runner-up answer (a different path or tree) costs at most this much more than the optimum. */
export const MAX_DECOY_GAP = 2;
/** No edge on the board is more than this much heavier than the heaviest edge of the two answers. */
export const MAX_WEIGHT_SLACK = 3;
/** Weights of the weighted games: a narrow range keeps every edge a believable option. */
const WEIGHTS = { minWeight: 1, maxWeight: 9, weights: "bell" } as const;
/** Shortest path: the roads leaving the start differ by at most this much, so the first move is a real choice. */
export const MAX_START_SPREAD = 3;

const edgesOf = (graph: Graph, path: string[]) => path.slice(1).map((id, i) => findEdge(graph.edges, path[i], id)!);
const heaviest = (edges: GraphEdge[]) => Math.max(...edges.map((e) => e.weight));

/** No outlier edge that can be ruled out at a glance (e.g. a 15 next to answers made of 1–5). */
export function weightsArePlausible(graph: Graph, answerEdges: GraphEdge[]): boolean {
  return heaviest(graph.edges) <= heaviest(answerEdges) + MAX_WEIGHT_SLACK;
}

interface Candidate {
  graph: Graph;
  source: string;
  target: string;
  score: number;
  pathNodes: number;
}

/**
 * Best (source, target) pair of a graph. A pair qualifies when:
 * - start and target are not directly connected;
 * - the cheapest route is unique and a different route costs only 1–2 more (the decoy);
 * - no edge is an obvious outlier compared with the edges of those two routes.
 * In strict mode it must also not be obvious from the first move:
 * - a runner-up leaves the start by a different road than the best route;
 * - the roads leaving the start have similar weights (spread ≤ MAX_START_SPREAD).
 * Among qualifying pairs, prefer long routes, a 1-point decoy, "traps" (decoy uses fewer edges)
 * and graphs where always taking the cheapest next road does not reach the target optimally.
 */
function bestPair(graph: Graph, strict: boolean): Candidate | null {
  let best: Candidate | null = null;
  const ids = graph.nodes.map((n) => n.id);
  for (const source of ids) {
    const startWeights = graph.edges.filter((e) => e.source === source || e.target === source).map((e) => e.weight);
    const startSpread = Math.max(...startWeights) - Math.min(...startWeights);
    if (strict && (startWeights.length < 2 || startSpread > MAX_START_SPREAD)) continue;
    for (const target of ids) {
      if (source === target || findEdge(graph.edges, source, target)) continue;
      const paths = allSimplePaths(graph, source, target);
      const [first, second] = paths;
      if (!second) continue;
      const gap = second.cost - first.cost;
      if (gap < 1 || gap > MAX_DECOY_GAP) continue;
      // Runner-ups: every route that costs as much as the second best (ties included).
      const runnersUp = paths.filter((p) => p.cost === second.cost);
      if (strict && !runnersUp.some((p) => p.path[1] !== first.path[1])) continue;
      const answers = [first, ...runnersUp].flatMap((p) => edgesOf(graph, p.path));
      if (!weightsArePlausible(graph, answers)) continue;
      const trap = second.path.length < first.path.length;
      const greedyFails = greedyWalkCost(graph, source, target) !== first.cost;
      const score = first.path.length * 10 + (trap ? 5 : 0) + (gap === 1 ? 3 : 0) + (greedyFails ? 4 : 0);
      if (!best || score > best.score) best = { graph, source, target, score, pathNodes: first.path.length };
    }
  }
  return best;
}

/** Cost of always taking the cheapest road to an unvisited node (Infinity if it gets stuck). */
function greedyWalkCost(graph: Graph, source: string, target: string): number {
  const visited = new Set([source]);
  let current = source;
  let cost = 0;
  while (current !== target) {
    const here = current;
    const next = graph.edges
      .filter((e) => (e.source === here && !visited.has(e.target)) || (e.target === here && !visited.has(e.source)))
      .sort((x, y) => x.weight - y.weight)[0];
    if (!next) return Infinity;
    current = next.source === here ? next.target : next.source;
    visited.add(current);
    cost += next.weight;
  }
  return cost;
}

/**
 * Renames nodes so the source is "A" and the target sits on the opposite side of the circle
 * (the board places nodes around a circle in array order).
 */
function arrange({ graph, source, target }: Candidate, seed: string): Graph {
  const n = graph.nodes.length;
  const targetIndex = Math.floor(n / 2);
  const others = graph.nodes.map((node) => node.id).filter((id) => id !== source && id !== target);
  const order: string[] = [];
  for (let i = 0, o = 0; i < n; i++) {
    order.push(i === 0 ? source : i === targetIndex ? target : others[o++]);
  }
  const rename = Object.fromEntries(order.map((oldId, i) => [oldId, LABELS[i]]));

  return {
    seed,
    nodes: order.map((_, i) => ({ id: LABELS[i] })),
    edges: graph.edges.map((e) => ({ ...e, source: rename[e.source], target: rename[e.target] })),
    source: "A",
    target: LABELS[targetIndex],
  };
}

/**
 * Shortest-path puzzle: start and target are never adjacent, the optimal route
 * passes through at least two other nodes and a second route is almost as cheap. Deterministic per seed (retries use derived seeds).
 */
export function generateShortestPathPuzzle(seed: string): Graph {
  const graphs = Array.from({ length: MAX_ATTEMPTS }, (_, attempt) =>
    generateGraph(attempt === 0 ? seed : `${seed}#${attempt}`, { nodes: 7, extraEdges: 5, ...WEIGHTS }),
  );
  let fallback: Candidate | null = null;
  // Strict rules first; if no graph meets them, relax the first-move rules.
  for (const strict of [true, false]) {
    for (const graph of graphs) {
      const pick = bestPair(graph, strict);
      if (!pick) continue;
      if (pick.pathNodes >= MIN_PATH_NODES) return arrange(pick, seed);
      if (!fallback || pick.score > fallback.score) fallback = pick;
    }
  }
  // Practically unreachable; still returns a playable, non-adjacent puzzle.
  return arrange(fallback!, seed);
}

/** How well a graph fits the MST rules; 4 means every rule holds, 0 means the minimum tree is not unique. */
function mstQuality(graph: Graph): number {
  const tree = kruskal(graph).edges;
  const gaps = mstSwapGaps(graph, tree);
  if (!gaps.every((g) => g.gap > 0)) return 0;
  const decoy = Math.min(...gaps.map((g) => g.gap)) <= MAX_DECOY_GAP;
  // A road cheaper than some road of the answer must still be left out (it would close a loop),
  // so "just take the n − 1 cheapest roads" does not work.
  const cheapTrap = gaps.some((g) => g.edge.weight < heaviest(tree));
  return 1 + (decoy ? 1 : 0) + (cheapTrap ? 1 : 0) + (weightsArePlausible(graph, tree) ? 1 : 0);
}

/**
 * Minimum spanning tree puzzle. Prefers graphs where the minimum tree is unique, swapping one
 * road gives a tree only 1–2 heavier (the decoy), some cheap road must be left out because it
 * closes a loop, and no road is an obvious outlier. Deterministic per seed.
 */
export function generateMstPuzzle(seed: string): Graph {
  let fallback: { graph: Graph; quality: number } | null = null;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const graph = generateGraph(attempt === 0 ? seed : `${seed}#${attempt}`, { nodes: 6, ...WEIGHTS });
    const quality = mstQuality(graph);
    if (quality === 4) return { ...graph, seed };
    if (!fallback || quality > fallback.quality) fallback = { graph, quality };
  }
  return { ...fallback!.graph, seed };
}

/** Guards: no node may have more than this many roads above the quietest node (no obvious hub). */
export const MAX_DEGREE_SPREAD = 3;
const GUARDS_ATTEMPTS = 300;

/** How well a graph fits the guards rules; 4 means every rule holds. */
function guardsQuality(graph: Graph): number {
  const { size, optimal, nearMisses } = vertexCoverStats(graph);
  const deg = Object.values(degrees(graph));
  const noGiveaway = deg.filter((d) => d === 1).length <= 1 && Math.max(...deg) - Math.min(...deg) <= MAX_DEGREE_SPREAD;
  const greedyFails = greedyVertexCover(graph).length > size;
  return (greedyFails ? 1 : 0) + (optimal === 1 ? 1 : 0) + (nearMisses > 0 ? 1 : 0) + (noGiveaway ? 1 : 0);
}

/**
 * Guards (vertex cover) puzzle. Prefers graphs where:
 * - the obvious greedy move (guard the busiest node first) needs one guard too many;
 * - exactly one placement reaches the minimum, and another of the same size misses a single road;
 * - nothing gives the answer away: at most one dead-end node and no node far busier than the rest.
 * Falls back to the best graph seen if no attempt meets every rule. Deterministic per seed.
 */
export function generateGuardsPuzzle(seed: string): Graph {
  let fallback: { graph: Graph; quality: number } | null = null;
  for (let attempt = 0; attempt < GUARDS_ATTEMPTS; attempt++) {
    const graph = generateGraph(attempt === 0 ? seed : `${seed}#${attempt}`, { nodes: 8, extraEdges: 4 });
    const quality = guardsQuality(graph);
    if (quality === 4) return { ...graph, seed };
    if (!fallback || quality > fallback.quality) fallback = { graph, quality };
  }
  return { ...fallback!.graph, seed };
}

const COLORING_ATTEMPTS = 150;

/** How well a graph fits the colouring rules; 4 means every rule holds. */
function coloringQuality(graph: Graph): number {
  const chi = chromaticNumber(graph);
  const threeColors = chi === 3;
  const unique = countColorings(graph, chi, 2) === 1;
  const greedyFails = greedyColoringSize(graph) === chi + 1;
  const noGiveaway = Math.min(...Object.values(degrees(graph))) >= 2;
  return (threeColors ? 1 : 0) + (unique ? 1 : 0) + (greedyFails ? 1 : 0) + (noGiveaway ? 1 : 0);
}

/**
 * Colouring puzzle. Prefers graphs where:
 * - 3 colours are needed and there is only one way to split the nodes into 3 colour groups,
 *   so the answer is found by deduction, Sudoku-style;
 * - colouring A, B, C… in order with the first colour that fits ends up using exactly one colour more (the decoy);
 * - every node has at least two neighbours, so no node is free to take any colour.
 * Falls back to the best graph seen if no attempt meets every rule. Deterministic per seed.
 */
export function generateColoringPuzzle(seed: string): Graph {
  let fallback: { graph: Graph; quality: number } | null = null;
  for (let attempt = 0; attempt < COLORING_ATTEMPTS; attempt++) {
    const graph = generateGraph(attempt === 0 ? seed : `${seed}#${attempt}`, { nodes: 7, extraEdges: 6 });
    const quality = coloringQuality(graph);
    if (quality === 4) return { ...graph, seed };
    if (!fallback || quality > fallback.quality) fallback = { graph, quality };
  }
  return { ...fallback!.graph, seed };
}
