import { describe, expect, it } from "vitest";
import { DependencyGraph } from "../../src/graph/graph.js";
import { BoundedTraversal } from "../../src/graph/traversal.js";

describe("DependencyGraph & BoundedTraversal", () => {
  it("traverses directed caller and callee edges within depth limit 2", () => {
    const graph = new DependencyGraph();

    // Node 1: AuthGuard -> Node 2: AuthProvider -> Node 3: ApiClient
    graph.addNode({ id: 1, relativePath: "src/auth/guard.ts", isTest: false });
    graph.addNode({ id: 2, relativePath: "src/auth/provider.ts", isTest: false });
    graph.addNode({ id: 3, relativePath: "src/api/client.ts", isTest: false });
    graph.addNode({ id: 4, relativePath: "src/deep/unrelated.ts", isTest: false });

    // Guard calls Provider (1 -> 2)
    graph.addEdge({ sourceId: 1, targetId: 2, edgeType: "import", weight: 1.0 });
    // Provider calls ApiClient (2 -> 3)
    graph.addEdge({ sourceId: 2, targetId: 3, edgeType: "import", weight: 1.0 });
    // ApiClient calls Unrelated (3 -> 4)
    graph.addEdge({ sourceId: 3, targetId: 4, edgeType: "import", weight: 1.0 });

    const traversal = new BoundedTraversal(graph);
    // Seed at Provider (Node 2)
    const result = traversal.traverse([2], 2);

    expect(result.visited.has(2)).toBe(true); // Seed at depth 0
    expect(result.visited.has(3)).toBe(true); // Outbound callee at depth 1
    expect(result.visited.has(1)).toBe(true); // Inbound caller at depth 1
    expect(result.visited.has(4)).toBe(true); // 2-hop callee at depth 2

    const node3Res = result.visited.get(3)!;
    expect(node3Res.depth).toBe(1);
    expect(node3Res.decayScore).toBeGreaterThan(0.5);

    const node4Res = result.visited.get(4)!;
    expect(node4Res.depth).toBe(2);
    expect(node4Res.decayScore).toBeLessThan(node3Res.decayScore);
  });
});
