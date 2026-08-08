export interface GraphNode {
  id: number;
  relativePath: string;
  isTest: boolean;
  packageName?: string;
}

export interface GraphEdge {
  sourceId: number;
  targetId: number;
  edgeType: string;
  weight: number;
}

export class DependencyGraph {
  private nodes: Map<number, GraphNode> = new Map();
  private outboundEdges: Map<number, GraphEdge[]> = new Map();
  private inboundEdges: Map<number, GraphEdge[]> = new Map();

  public addNode(node: GraphNode): void {
    this.nodes.set(node.id, node);
    if (!this.outboundEdges.has(node.id)) this.outboundEdges.set(node.id, []);
    if (!this.inboundEdges.has(node.id)) this.inboundEdges.set(node.id, []);
  }

  public addEdge(edge: GraphEdge): void {
    const outList = this.outboundEdges.get(edge.sourceId) || [];
    outList.push(edge);
    this.outboundEdges.set(edge.sourceId, outList);

    const inList = this.inboundEdges.get(edge.targetId) || [];
    inList.push(edge);
    this.inboundEdges.set(edge.targetId, inList);
  }

  public getNode(id: number): GraphNode | undefined {
    return this.nodes.get(id);
  }

  public getOutbound(nodeId: number): GraphEdge[] {
    return this.outboundEdges.get(nodeId) || [];
  }

  public getInbound(nodeId: number): GraphEdge[] {
    return this.inboundEdges.get(nodeId) || [];
  }

  public getAllNodes(): GraphNode[] {
    return Array.from(this.nodes.values());
  }

  public size(): number {
    return this.nodes.size;
  }
}
