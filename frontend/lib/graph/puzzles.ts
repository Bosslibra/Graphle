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
const WEIGHTS = { minWeight: 1, maxWeight: 9 };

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
 * Among qualifying pairs, prefer long routes, a 1-point decoy and "traps" (decoy uses fewer edges).
 */
function bestPair(graph: Graph): Candidate | null {
  let best: Candidate | null = null;
  const ids = graph.nodes.map((n) => n.id);
  for (const source of ids) {
    for (const target of ids) {
      if (source >= target || findEdge(graph.edges, source, target)) continue;
      const paths = allSimplePaths(graph, source, target);
      const [first, second] = paths;
      if (!second) continue;
      const gap = second.cost - first.cost;
      if (gap < 1 || gap > MAX_DECOY_GAP) continue;
      // Answers: the best route and every runner-up (ties included).
      const answers = paths.filter((p) => p.cost <= second.cost).flatMap((p) => edgesOf(graph, p.path));
      if (!weightsArePlausible(graph, answers)) continue;
      const trap = second.path.length < first.path.length;
      const score = first.path.length * 10 + (trap ? 5 : 0) + (gap === 1 ? 3 : 0);
      if (!best || score > best.score) best = { graph, source, target, score, pathNodes: first.path.length };
    }
  }
  return best;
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
  let fallback: Candidate | null = null;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const graph = generateGraph(attempt === 0 ? seed : `${seed}#${attempt}`, { nodes: 7, extraEdges: 5, ...WEIGHTS });
    const pick = bestPair(graph);
    if (!pick) continue;
    if (pick.pathNodes >= MIN_PATH_NODES) return arrange(pick, seed);
    if (!fallback || pick.score > fallback.score) fallback = pick;
  }
  // Practically unreachable; still returns a playable, non-adjacent puzzle.
  return arrange(fallback!, seed);
}

/**
 * Minimum spanning tree puzzle: the minimum tree is unique, swapping one edge gives
 * a tree only 1–2 heavier (the decoy), and no edge is an obvious outlier. Deterministic per seed.
 */
export function generateMstPuzzle(seed: string): Graph {
  let fallback: Graph | null = null;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const graph = generateGraph(attempt === 0 ? seed : `${seed}#${attempt}`, { nodes: 6, ...WEIGHTS });
    const tree = kruskal(graph).edges;
    const gaps = mstSwapGaps(graph, tree).map((g) => g.gap);
    const unique = gaps.every((g) => g > 0);
    const decoy = Math.min(...gaps) <= MAX_DECOY_GAP;
    if (unique && decoy && weightsArePlausible(graph, tree)) return { ...graph, seed };
    if (unique) fallback ??= graph;
  }
  return { ...(fallback ?? generateGraph(seed, { nodes: 6, ...WEIGHTS })), seed };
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
