import { createRng, dailyNumber, dailySeed, isValidSeed, msUntilNextDaily, utcDateKey } from "@/lib/graph/random";
import { generateGraph } from "@/lib/graph/generate";
import {
  allSimplePaths,
  bfsOrder,
  chromaticNumber,
  countColorings,
  degrees,
  greedyColoringSize,
  dijkstra,
  greedyVertexCover,
  isVertexCover,
  minVertexCover,
  isProperColoring,
  isSpanningTree,
  kruskal,
  mstSwapGaps,
  vertexCoverStats,
} from "@/lib/graph/algorithms";
import {
  generateColoringPuzzle,
  generateGuardsPuzzle,
  generateMstPuzzle,
  generateShortestPathPuzzle,
  MAX_DECOY_GAP,
  MAX_DEGREE_SPREAD,
  MAX_START_SPREAD,
  MAX_WEIGHT_SLACK,
  MIN_PATH_NODES,
} from "@/lib/graph/puzzles";
import { findEdge } from "@/lib/graph/types";
import { circleLayout, layoutEdgeLabels } from "@/lib/graph/layout";
import { Graph } from "@/lib/graph/types";
import { computeStreak } from "@/lib/progress";

/** Small hand-made graph:
 *  A-B 1, B-C 2, A-C 4, C-D 1, B-D 5
 */
const G: Graph = {
  seed: "test",
  nodes: ["A", "B", "C", "D"].map((id) => ({ id })),
  edges: [
    { id: "e1", source: "A", target: "B", weight: 1 },
    { id: "e2", source: "B", target: "C", weight: 2 },
    { id: "e3", source: "A", target: "C", weight: 4 },
    { id: "e4", source: "C", target: "D", weight: 1 },
    { id: "e5", source: "B", target: "D", weight: 5 },
  ],
};

function isConnected(graph: Graph) {
  return bfsOrder(graph, graph.nodes[0].id).length === graph.nodes.length;
}

describe("random", () => {
  test("same seed gives the same sequence", () => {
    const a = createRng("abc");
    const b = createRng("abc");
    expect([a.next(), a.next(), a.int(1, 15)]).toEqual([b.next(), b.next(), b.int(1, 15)]);
  });

  test("int stays within bounds", () => {
    const rng = createRng("bounds");
    for (let i = 0; i < 500; i++) {
      const v = rng.int(1, 15);
      expect(v).toBeGreaterThanOrEqual(1);
      expect(v).toBeLessThanOrEqual(15);
    }
  });

  test("daily seed and number use UTC dates", () => {
    const date = new Date("2026-01-03T23:30:00Z");
    expect(utcDateKey(date)).toBe("2026-01-03");
    expect(dailySeed("mst", date)).toBe("mst-2026-01-03");
    expect(dailyNumber(new Date("2026-01-01T00:00:00Z"))).toBe(1);
    expect(dailyNumber(date)).toBe(3);
    expect(msUntilNextDaily(date)).toBe(30 * 60 * 1000);
  });

  test("seed validation", () => {
    expect(isValidSeed("ABC123")).toBe(true);
    expect(isValidSeed("mst-2026-01-03")).toBe(true);
    expect(isValidSeed("<script>")).toBe(false);
    expect(isValidSeed("")).toBe(false);
    expect(isValidSeed(undefined)).toBe(false);
  });
});

describe("generateGraph", () => {
  test("is deterministic per seed", () => {
    expect(generateGraph("XYZ123")).toEqual(generateGraph("XYZ123"));
    expect(generateGraph("XYZ123")).not.toEqual(generateGraph("XYZ124"));
  });

  test.each(Array.from({ length: 50 }, (_, i) => `seed${i}`))("graph %s is connected and simple", (seed) => {
    const g = generateGraph(seed, { nodes: 7, extraEdges: 5 });
    expect(g.nodes).toHaveLength(7);
    expect(g.edges.length).toBe(6 + 5);
    expect(isConnected(g)).toBe(true);
    const pairs = g.edges.map((e) => [e.source, e.target].sort().join());
    expect(new Set(pairs).size).toBe(pairs.length);
    expect(g.edges.every((e) => e.source !== e.target && e.weight >= 1 && e.weight <= 15)).toBe(true);
  });
});

describe("algorithms", () => {
  test("dijkstra finds the cheapest path", () => {
    expect(dijkstra(G, "A", "D")).toEqual({ path: ["A", "B", "C", "D"], cost: 4 });
  });

  test("kruskal finds the minimum spanning tree", () => {
    const mst = kruskal(G);
    expect(mst.weight).toBe(4);
    expect(mst.edges.map((e) => e.id).sort()).toEqual(["e1", "e2", "e4"]);
  });

  test("isSpanningTree rejects cycles and missing nodes", () => {
    const [e1, e2, e3, e4] = G.edges;
    expect(isSpanningTree(G, [e1, e2, e4])).toBe(true);
    expect(isSpanningTree(G, [e1, e2, e3])).toBe(false); // cycle A-B-C, D left out
    expect(isSpanningTree(G, [e1, e2])).toBe(false);
  });

  test("ties: any minimum tree is valid", () => {
    const square: Graph = {
      seed: "sq",
      nodes: ["A", "B", "C", "D"].map((id) => ({ id })),
      edges: [
        { id: "e1", source: "A", target: "B", weight: 1 },
        { id: "e2", source: "B", target: "C", weight: 1 },
        { id: "e3", source: "C", target: "D", weight: 1 },
        { id: "e4", source: "D", target: "A", weight: 1 },
      ],
    };
    const alternative = [square.edges[1], square.edges[2], square.edges[3]];
    expect(isSpanningTree(square, alternative)).toBe(true);
    expect(alternative.reduce((s, e) => s + e.weight, 0)).toBe(kruskal(square).weight);
  });

  test("bfsOrder visits neighbours alphabetically, level by level", () => {
    expect(bfsOrder(G, "A")).toEqual(["A", "B", "C", "D"]);
    expect(bfsOrder(G, "D")).toEqual(["D", "B", "C", "A"]);
  });

  test("chromatic number and proper colouring", () => {
    // G contains triangle A-B-C → needs 3 colours
    expect(chromaticNumber(G)).toBe(3);
    expect(isProperColoring(G, { A: 0, B: 1, C: 2, D: 0 })).toBe(true);
    expect(isProperColoring(G, { A: 0, B: 0, C: 2, D: 1 })).toBe(false);
    expect(isProperColoring(G, { A: 0, B: 1, C: 2 })).toBe(false);
  });

  test("chromatic number of a tree is 2", () => {
    const path: Graph = { seed: "p", nodes: G.nodes, edges: [G.edges[0], G.edges[1], G.edges[3]] };
    expect(chromaticNumber(path)).toBe(2);
  });
});

describe("shortest path puzzle", () => {
  const seeds = Array.from({ length: 1000 }, (_, i) => `sp${i}`);

  test("is deterministic per seed and keeps the requested seed", () => {
    expect(generateShortestPathPuzzle("ABC123")).toEqual(generateShortestPathPuzzle("ABC123"));
    expect(generateShortestPathPuzzle("ABC123").seed).toBe("ABC123");
  });

  test("start and target are never adjacent and the optimal path has intermediate nodes", () => {
    for (const seed of seeds) {
      const g = generateShortestPathPuzzle(seed);
      expect(g.source).toBe("A");
      expect(findEdge(g.edges, g.source!, g.target!)).toBeUndefined();
      const { path } = dijkstra(g, g.source!, g.target!);
      expect(path.length).toBeGreaterThanOrEqual(MIN_PATH_NODES);
      expect(isConnected(g)).toBe(true);
    }
  });

  test("start and target sit on opposite sides of the board", () => {
    const g = generateShortestPathPuzzle("opposite");
    const n = g.nodes.length;
    expect(g.nodes[0].id).toBe(g.source);
    expect(g.nodes[Math.floor(n / 2)].id).toBe(g.target);
  });

  test("edges reference existing nodes and are not duplicated", () => {
    for (const seed of seeds.slice(0, 100)) {
      const g = generateShortestPathPuzzle(seed);
      const ids = new Set(g.nodes.map((n) => n.id));
      expect(g.edges.every((e) => ids.has(e.source) && ids.has(e.target))).toBe(true);
      const pairs = g.edges.map((e) => [e.source, e.target].sort().join());
      expect(new Set(pairs).size).toBe(pairs.length);
    }
  });
});

describe("decoys and plausible weights", () => {
  const maxWeight = (edges: { weight: number }[]) => Math.max(...edges.map((e) => e.weight));
  const pathEdges = (g: Graph, path: string[]) => path.slice(1).map((id, i) => findEdge(g.edges, path[i], id)!);

  test("allSimplePaths lists every route, cheapest first", () => {
    expect(allSimplePaths(G, "A", "D").map((p) => p.cost)).toEqual([4, 5, 6, 11]);
  });

  test("mstSwapGaps measures how much heavier each alternative tree is", () => {
    // MST {A-B 1, B-C 2, C-D 1}: A-C 4 could replace B-C 2 (+2), B-D 5 could replace B-C 2 (+3).
    const gaps = Object.fromEntries(mstSwapGaps(G, kruskal(G).edges).map((g) => [g.edge.id, g.gap]));
    expect(gaps).toEqual({ e3: 2, e5: 3 });
  });

  test("shortest path: unique best route, a runner-up 1-2 more, no outlier edge", () => {
    for (let i = 0; i < 300; i++) {
      const g = generateShortestPathPuzzle(`dp${i}`);
      const paths = allSimplePaths(g, g.source!, g.target!);
      const [first, second] = paths;
      const gap = second.cost - first.cost;
      expect(gap).toBeGreaterThanOrEqual(1);
      expect(gap).toBeLessThanOrEqual(MAX_DECOY_GAP);
      const answers = paths.filter((p) => p.cost <= second.cost).flatMap((p) => pathEdges(g, p.path));
      expect(maxWeight(g.edges)).toBeLessThanOrEqual(maxWeight(answers) + MAX_WEIGHT_SLACK);
      // The first move is a real choice: similar roads out of the start, and a runner-up takes another one.
      const start = g.edges.filter((e) => e.source === g.source || e.target === g.source).map((e) => e.weight);
      expect(Math.max(...start) - Math.min(...start)).toBeLessThanOrEqual(MAX_START_SPREAD);
      const runnersUp = paths.filter((p) => p.cost === second.cost);
      expect(runnersUp.some((p) => p.path[1] !== first.path[1])).toBe(true);
    }
  });

  test("mst: unique minimum tree, a one-swap tree 1-2 heavier, no outlier edge", () => {
    expect(generateMstPuzzle("ABC123")).toEqual(generateMstPuzzle("ABC123"));
    for (let i = 0; i < 300; i++) {
      const g = generateMstPuzzle(`dm${i}`);
      expect(g.seed).toBe(`dm${i}`);
      expect(isConnected(g)).toBe(true);
      const tree = kruskal(g).edges;
      const gaps = mstSwapGaps(g, tree).map((x) => x.gap);
      expect(Math.min(...gaps)).toBeGreaterThanOrEqual(1);
      expect(Math.min(...gaps)).toBeLessThanOrEqual(MAX_DECOY_GAP);
      expect(maxWeight(g.edges)).toBeLessThanOrEqual(maxWeight(tree) + MAX_WEIGHT_SLACK);
    }
  });

  test("mst: nearly always a cheap road must be left out because it closes a loop", () => {
    let traps = 0;
    for (let i = 0; i < 300; i++) {
      const g = generateMstPuzzle(`dm${i}`);
      const tree = kruskal(g).edges;
      if (mstSwapGaps(g, tree).some((x) => x.edge.weight < maxWeight(tree))) traps++;
    }
    expect(traps).toBeGreaterThanOrEqual(285);
  });

  test("bell weights cluster around the middle of the range", () => {
    const counts: Record<number, number> = {};
    for (let i = 0; i < 300; i++) {
      generateGraph(`bell${i}`, { nodes: 7, minWeight: 1, maxWeight: 9, weights: "bell" }).edges.forEach(
        (e) => (counts[e.weight] = (counts[e.weight] ?? 0) + 1),
      );
    }
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    const middle = [4, 5, 6].reduce((sum, w) => sum + (counts[w] ?? 0), 0);
    const extremes = (counts[1] ?? 0) + (counts[9] ?? 0);
    expect(Object.keys(counts).map(Number).every((w) => w >= 1 && w <= 9)).toBe(true);
    expect(middle / total).toBeGreaterThan(0.5);
    expect(extremes / total).toBeLessThan(0.05);
  });
});

describe("guards (vertex cover)", () => {
  test("minimum vertex cover of the sample graph", () => {
    // A-B, B-C, A-C, C-D, B-D: the triangle needs 2 guards, {B, C} also covers D.
    expect(minVertexCover(G).sort()).toEqual(["B", "C"]);
    expect(isVertexCover(G, new Set(["B", "C"]))).toBe(true);
    expect(isVertexCover(G, new Set(["A", "D"]))).toBe(false);
  });

  test("vertexCoverStats counts minimum covers and near-misses", () => {
    // Size 2: only {B, C} works; every other pair leaves exactly one road unwatched.
    expect(vertexCoverStats(G)).toEqual({ size: 2, optimal: 1, nearMisses: 5 });
  });

  test("puzzles: greedy fails, one optimal placement, a near-miss, no giveaway", () => {
    expect(generateGuardsPuzzle("ABC123")).toEqual(generateGuardsPuzzle("ABC123"));
    for (let i = 0; i < 100; i++) {
      const g = generateGuardsPuzzle(`gd${i}`);
      expect(g.seed).toBe(`gd${i}`);
      expect(isConnected(g)).toBe(true);
      const best = minVertexCover(g);
      expect(isVertexCover(g, new Set(best))).toBe(true);
      expect(greedyVertexCover(g).length).toBeGreaterThan(best.length);
      const stats = vertexCoverStats(g);
      expect(stats.size).toBe(best.length);
      expect(stats.optimal).toBe(1);
      expect(stats.nearMisses).toBeGreaterThan(0);
      const deg = Object.values(degrees(g));
      expect(deg.filter((d) => d === 1).length).toBeLessThanOrEqual(1);
      expect(Math.max(...deg) - Math.min(...deg)).toBeLessThanOrEqual(MAX_DEGREE_SPREAD);
    }
  });
});

describe("colouring puzzle", () => {
  test("countColorings ignores renamed colours and greedyColoringSize follows label order", () => {
    // G: triangle A-B-C plus D next to B and C → D must take A's colour, the only 3-colouring.
    expect(countColorings(G, 3)).toBe(1);
    // Square A-B-C-D: 2 colours, one way; 3 colours, two ways ({A,C}|B|D and {B,D}|A|C).
    const square: Graph = {
      seed: "sq",
      nodes: ["A", "B", "C", "D"].map((id) => ({ id })),
      edges: [
        { id: "e1", source: "A", target: "B", weight: 1 },
        { id: "e2", source: "B", target: "C", weight: 1 },
        { id: "e3", source: "C", target: "D", weight: 1 },
        { id: "e4", source: "D", target: "A", weight: 1 },
      ],
    };
    expect(countColorings(square, 2)).toBe(1);
    expect(countColorings(square, 3)).toBe(2);
    // In label order the square needs only 2: A=1st, B=2nd, C=1st, D=2nd.
    expect(greedyColoringSize(square)).toBe(2);
    // Path A-D-C-B needs 2 colours, but in label order: A=1st, B=1st, C=2nd, D is next to both → 3rd.
    const trap: Graph = {
      seed: "trap",
      nodes: square.nodes,
      edges: [
        { id: "e1", source: "A", target: "D", weight: 1 },
        { id: "e2", source: "D", target: "C", weight: 1 },
        { id: "e3", source: "C", target: "B", weight: 1 },
      ],
    };
    expect(chromaticNumber(trap)).toBe(2);
    expect(greedyColoringSize(trap)).toBe(3);
  });

  test("puzzles: 3 colours, one optimal colouring, greedy needs a 4th, no free node", () => {
    expect(generateColoringPuzzle("ABC123")).toEqual(generateColoringPuzzle("ABC123"));
    for (let i = 0; i < 100; i++) {
      const g = generateColoringPuzzle(`co${i}`);
      expect(g.seed).toBe(`co${i}`);
      expect(isConnected(g)).toBe(true);
      expect(chromaticNumber(g)).toBe(3);
      expect(countColorings(g, 3)).toBe(1);
      expect(greedyColoringSize(g)).toBe(4);
      expect(Math.min(...Object.values(degrees(g)))).toBeGreaterThanOrEqual(2);
    }
  });
});

describe("streak", () => {
  const today = new Date("2026-03-10T12:00:00Z");
  test("counts consecutive days ending today", () => {
    expect(computeStreak(["2026-03-08", "2026-03-09", "2026-03-10"], today)).toBe(3);
  });
  test("still counts if today is not played yet", () => {
    expect(computeStreak(["2026-03-08", "2026-03-09"], today)).toBe(2);
  });
  test("breaks on a gap", () => {
    expect(computeStreak(["2026-03-06", "2026-03-08"], today)).toBe(0);
    expect(computeStreak([], today)).toBe(0);
  });
});

describe("edge label layout", () => {
  const minLabelDistance = (g: ReturnType<typeof generateGraph>) => {
    const pos = circleLayout(g, 330);
    const labels = Object.values(layoutEdgeLabels(pos, g.edges, { nodeRadius: 24 }));
    let min = Infinity;
    labels.forEach((a, i) => labels.slice(i + 1).forEach((b) => (min = Math.min(min, Math.hypot(a.x - b.x, a.y - b.y)))));
    return min;
  };

  it("never stacks labels of edges that cross at the centre", () => {
    // 6 nodes on a circle: the three diameters share the same midpoint.
    for (let i = 0; i < 300; i++) expect(minLabelDistance(generateMstPuzzle(`mst-${i}`))).toBeGreaterThan(26);
  });

  it("keeps shortest-path labels apart", () => {
    for (let i = 0; i < 300; i++) expect(minLabelDistance(generateShortestPathPuzzle(`sp-${i}`))).toBeGreaterThan(20);
  });

  it("keeps each label on its own edge, upright", () => {
    const g = generateShortestPathPuzzle("labels");
    const pos = circleLayout(g, 330);
    const labels = layoutEdgeLabels(pos, g.edges, { nodeRadius: 24 });
    for (const e of g.edges) {
      const { x, y, angle } = labels[e.id];
      const a = pos[e.source], b = pos[e.target];
      const cross = (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x);
      expect(Math.abs(cross) / Math.hypot(b.x - a.x, b.y - a.y)).toBeLessThan(0.5);
      expect(angle).toBeGreaterThan(-90);
      expect(angle).toBeLessThanOrEqual(90);
    }
  });
});
