import { Graph, GraphEdge } from "@/lib/graph/types";

type Adjacency = Record<string, { to: string; w: number }[]>;

/** Adjacency list; neighbours sorted alphabetically for deterministic visits. */
export function adjacency(graph: Graph): Adjacency {
  const adj: Adjacency = {};
  graph.nodes.forEach((n) => (adj[n.id] = []));
  graph.edges.forEach((e) => {
    adj[e.source].push({ to: e.target, w: e.weight });
    adj[e.target].push({ to: e.source, w: e.weight });
  });
  Object.values(adj).forEach((list) => list.sort((a, b) => a.to.localeCompare(b.to)));
  return adj;
}

/** Dijkstra shortest path between two nodes. */
export function dijkstra(graph: Graph, source: string, target: string): { path: string[]; cost: number } {
  const adj = adjacency(graph);
  const dist: Record<string, number> = {};
  const prev: Record<string, string | null> = {};
  const unvisited = new Set(graph.nodes.map((n) => n.id));

  graph.nodes.forEach((n) => {
    dist[n.id] = Infinity;
    prev[n.id] = null;
  });
  dist[source] = 0;

  while (unvisited.size > 0) {
    const current = [...unvisited].reduce((a, b) => (dist[a] <= dist[b] ? a : b));
    if (dist[current] === Infinity) break;
    unvisited.delete(current);
    if (current === target) break;

    for (const { to, w } of adj[current]) {
      if (dist[current] + w < dist[to]) {
        dist[to] = dist[current] + w;
        prev[to] = current;
      }
    }
  }

  const path: string[] = [];
  for (let c: string | null = target; c; c = prev[c]) path.unshift(c);
  return { path, cost: dist[target] };
}

/** Union–find, used by Kruskal and spanning-tree checks. */
function createUnionFind(ids: string[]) {
  const parent: Record<string, string> = {};
  ids.forEach((id) => (parent[id] = id));
  const find = (x: string): string => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  return {
    find,
    /** Returns false if a and b were already connected (the edge would close a cycle). */
    union(a: string, b: string): boolean {
      const ra = find(a);
      const rb = find(b);
      if (ra === rb) return false;
      parent[ra] = rb;
      return true;
    },
  };
}

/** Kruskal: minimum spanning tree edges and total weight. */
export function kruskal(graph: Graph): { edges: GraphEdge[]; weight: number } {
  const uf = createUnionFind(graph.nodes.map((n) => n.id));
  const sorted = [...graph.edges].sort((a, b) => a.weight - b.weight || a.id.localeCompare(b.id));
  const edges: GraphEdge[] = [];
  for (const e of sorted) {
    if (uf.union(e.source, e.target)) edges.push(e);
  }
  return { edges, weight: edges.reduce((s, e) => s + e.weight, 0) };
}

/** True when `edges` connect every node with no cycles (n − 1 edges). */
export function isSpanningTree(graph: Graph, edges: GraphEdge[]): boolean {
  if (edges.length !== graph.nodes.length - 1) return false;
  const uf = createUnionFind(graph.nodes.map((n) => n.id));
  return edges.every((e) => uf.union(e.source, e.target));
}

/** Breadth-first visit order from `source`, neighbours in alphabetical order. */
export function bfsOrder(graph: Graph, source: string): string[] {
  const adj = adjacency(graph);
  const order: string[] = [];
  const seen = new Set([source]);
  const queue = [source];
  while (queue.length > 0) {
    const current = queue.shift()!;
    order.push(current);
    for (const { to } of adj[current]) {
      if (!seen.has(to)) {
        seen.add(to);
        queue.push(to);
      }
    }
  }
  return order;
}

/** No edge joins two nodes of the same colour, and every node is coloured. */
export function isProperColoring(graph: Graph, colors: Record<string, number | undefined>): boolean {
  if (graph.nodes.some((n) => colors[n.id] === undefined)) return false;
  return graph.edges.every((e) => colors[e.source] !== colors[e.target]);
}

/** Minimum number of colours needed (brute-force backtracking; fine for small graphs). */
export function chromaticNumber(graph: Graph): number {
  const ids = graph.nodes.map((n) => n.id);
  const adj = adjacency(graph);

  const canColor = (k: number) => {
    const colors: Record<string, number> = {};
    const assign = (i: number): boolean => {
      if (i === ids.length) return true;
      const node = ids[i];
      for (let c = 0; c < k; c++) {
        if (adj[node].every(({ to }) => colors[to] !== c)) {
          colors[node] = c;
          if (assign(i + 1)) return true;
          delete colors[node];
        }
      }
      return false;
    };
    return assign(0);
  };

  for (let k = 1; k <= ids.length; k++) {
    if (canColor(k)) return k;
  }
  return ids.length;
}

/** True when every edge has at least one endpoint in `guards`. */
export function isVertexCover(graph: Graph, guards: ReadonlySet<string>): boolean {
  return graph.edges.every((e) => guards.has(e.source) || guards.has(e.target));
}

/** A minimum vertex cover (brute force over subsets by size; fine for small graphs). */
export function minVertexCover(graph: Graph): string[] {
  const ids = graph.nodes.map((n) => n.id);
  let best = ids;
  for (let mask = 0; mask < 1 << ids.length; mask++) {
    const pick = ids.filter((_, i) => mask & (1 << i));
    if (pick.length < best.length && isVertexCover(graph, new Set(pick))) best = pick;
  }
  return best;
}

/** Greedy cover: keep taking the node that watches the most unwatched edges (ties alphabetical). */
export function greedyVertexCover(graph: Graph): string[] {
  const guards = new Set<string>();
  let open = [...graph.edges];
  while (open.length > 0) {
    const counts: Record<string, number> = {};
    open.forEach((e) => {
      counts[e.source] = (counts[e.source] ?? 0) + 1;
      counts[e.target] = (counts[e.target] ?? 0) + 1;
    });
    const pick = Object.keys(counts).sort((a, b) => counts[b] - counts[a] || a.localeCompare(b))[0];
    guards.add(pick);
    open = open.filter((e) => e.source !== pick && e.target !== pick);
  }
  return [...guards];
}

/** Every simple path from `source` to `target` with its cost, cheapest first (fine for small graphs). */
export function allSimplePaths(graph: Graph, source: string, target: string): { path: string[]; cost: number }[] {
  const adj = adjacency(graph);
  const out: { path: string[]; cost: number }[] = [];
  const path = [source];
  const walk = (node: string, cost: number) => {
    if (node === target) {
      out.push({ path: [...path], cost });
      return;
    }
    for (const { to, w } of adj[node]) {
      if (path.includes(to)) continue;
      path.push(to);
      walk(to, cost + w);
      path.pop();
    }
  };
  walk(source, 0);
  return out.sort((a, b) => a.cost - b.cost);
}

/**
 * For each edge outside the tree: how much heavier it is than the heaviest tree edge
 * it could replace (the heaviest edge on the tree path between its endpoints).
 * Swapping in an edge with gap g gives another spanning tree that weighs exactly g more,
 * so all gaps > 0 means the minimum tree is unique, and a gap of 1 is a near-miss.
 */
export function mstSwapGaps(graph: Graph, tree: GraphEdge[]): { edge: GraphEdge; gap: number }[] {
  const treeAdj: Record<string, { to: string; w: number }[]> = {};
  graph.nodes.forEach((n) => (treeAdj[n.id] = []));
  tree.forEach((e) => {
    treeAdj[e.source].push({ to: e.target, w: e.weight });
    treeAdj[e.target].push({ to: e.source, w: e.weight });
  });
  /** Heaviest edge on the (unique) tree path from a to b. */
  const heaviest = (a: string, b: string): number => {
    const stack: [string, string | null, number][] = [[a, null, 0]];
    while (stack.length) {
      const [node, parent, max] = stack.pop()!;
      if (node === b) return max;
      for (const { to, w } of treeAdj[node]) if (to !== parent) stack.push([to, node, Math.max(max, w)]);
    }
    return Infinity;
  };
  const inTree = new Set(tree.map((e) => e.id));
  return graph.edges.filter((e) => !inTree.has(e.id)).map((edge) => ({ edge, gap: edge.weight - heaviest(edge.source, edge.target) }));
}

/**
 * Brute-force census of guard placements (fine for small graphs):
 * the minimum cover size, how many different minimum covers exist,
 * and how many placements of that size leave exactly one edge unwatched (near-misses).
 */
export function vertexCoverStats(graph: Graph): { size: number; optimal: number; nearMisses: number } {
  const ids = graph.nodes.map((n) => n.id);
  const bit = Object.fromEntries(ids.map((id, i) => [id, 1 << i]));
  const edgeMasks = graph.edges.map((e) => bit[e.source] | bit[e.target]);
  const unwatched = new Array<number>(1 << ids.length);
  let size = ids.length;
  for (let mask = 0; mask < 1 << ids.length; mask++) {
    unwatched[mask] = edgeMasks.filter((m) => (m & mask) === 0).length;
    if (unwatched[mask] === 0) size = Math.min(size, popcount(mask));
  }
  let optimal = 0;
  let nearMisses = 0;
  for (let mask = 0; mask < 1 << ids.length; mask++) {
    if (popcount(mask) !== size) continue;
    if (unwatched[mask] === 0) optimal++;
    else if (unwatched[mask] === 1) nearMisses++;
  }
  return { size, optimal, nearMisses };
}

function popcount(mask: number): number {
  let count = 0;
  for (let m = mask; m; m &= m - 1) count++;
  return count;
}

/** Number of edges touching each node. */
export function degrees(graph: Graph): Record<string, number> {
  const deg: Record<string, number> = Object.fromEntries(graph.nodes.map((n) => [n.id, 0]));
  graph.edges.forEach((e) => {
    deg[e.source]++;
    deg[e.target]++;
  });
  return deg;
}

/**
 * Proper colourings with exactly `k` colours, counted up to renaming the colours
 * (swapping red and blue is the same answer). 1 means the optimal colouring is unique.
 * Stops counting at `limit`; brute force, fine for small graphs.
 */
export function countColorings(graph: Graph, k: number, limit = Infinity): number {
  const ids = graph.nodes.map((n) => n.id);
  const adj = adjacency(graph);
  const colors: Record<string, number> = {};
  let count = 0;
  const assign = (i: number, used: number) => {
    if (count >= limit) return;
    if (i === ids.length) {
      if (used === k) count++;
      return;
    }
    const node = ids[i];
    // A new colour may only be the next unused one: this skips renamed copies of the same colouring.
    for (let c = 0; c < Math.min(used + 1, k); c++) {
      if (adj[node].some(({ to }) => colors[to] === c)) continue;
      colors[node] = c;
      assign(i + 1, Math.max(used, c + 1));
      delete colors[node];
    }
  };
  assign(0, 0);
  return count;
}

/** Colours used by the "natural" strategy: colour A, B, C… in order, each with the first colour that fits. */
export function greedyColoringSize(graph: Graph): number {
  const adj = adjacency(graph);
  const colors: Record<string, number> = {};
  for (const { id } of graph.nodes) {
    let c = 0;
    while (adj[id].some(({ to }) => colors[to] === c)) c++;
    colors[id] = c;
  }
  return new Set(Object.values(colors)).size;
}
