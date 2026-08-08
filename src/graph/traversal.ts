import type { DependencyGraph } from "./graph.js";

export interface TraversalNodeResult {
  nodeId: number;
  depth: number;
  decayScore: number;
  relationType: "seed" | "dependency" | "dependent" | "test";
  viaNodeId?: number;
}

export interface TraversalResult {
  visited: Map<number, TraversalNodeResult>;
  dependencyCount: number;
  dependentCount: number;
}

export class BoundedTraversal {
  private graph: DependencyGraph;

  constructor(graph: DependencyGraph) {
    this.graph = graph;
  }

  public traverse(seedNodeIds: number[], maxDepth: number = 2): TraversalResult {
    const visited = new Map<number, TraversalNodeResult>();
    let dependencyCount = 0;
    let dependentCount = 0;

    // Initialize seeds at depth 0
    for (const seedId of seedNodeIds) {
      visited.set(seedId, {
        nodeId: seedId,
        depth: 0,
        decayScore: 1.0,
        relationType: "seed",
      });
    }

    // Queue for BFS traversal: [nodeId, currentDepth]
    const queue: Array<{ id: number; depth: number }> = seedNodeIds.map((id) => ({ id, depth: 0 }));

    while (queue.length > 0) {
      const current = queue.shift()!;
      if (current.depth >= maxDepth) continue;

      const nextDepth = current.depth + 1;
      const decay = 1.0 / (nextDepth * 1.5); // Depth 1 = 0.67, Depth 2 = 0.33

      // 1. Explore Outbound Edges (Dependencies / Callees)
      const outbound = this.graph.getOutbound(current.id);
      for (const edge of outbound) {
        if (!visited.has(edge.targetId)) {
          const isTest = edge.edgeType === "test_of";
          visited.set(edge.targetId, {
            nodeId: edge.targetId,
            depth: nextDepth,
            decayScore: decay * edge.weight,
            relationType: isTest ? "test" : "dependency",
            viaNodeId: current.id,
          });
          dependencyCount++;
          queue.push({ id: edge.targetId, depth: nextDepth });
        }
      }

      // 2. Explore Inbound Edges (Dependents / Callers)
      const inbound = this.graph.getInbound(current.id);
      for (const edge of inbound) {
        if (!visited.has(edge.sourceId)) {
          visited.set(edge.sourceId, {
            nodeId: edge.sourceId,
            depth: nextDepth,
            decayScore: decay * edge.weight * 0.9, // Slightly lower weight for callers
            relationType: "dependent",
            viaNodeId: current.id,
          });
          dependentCount++;
          queue.push({ id: edge.sourceId, depth: nextDepth });
        }
      }
    }

    return {
      visited,
      dependencyCount,
      dependentCount,
    };
  }
}
