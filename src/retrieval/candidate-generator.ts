import type { ContextPilotConfig } from "../config/config.js";
import { DependencyGraph } from "../graph/graph.js";
import { BoundedTraversal } from "../graph/traversal.js";
import type { PromptIntent } from "../intent/classifier.js";
import type { DatabaseManager, FileRecord, SymbolRecord } from "../storage/database.js";

export interface CandidateItem {
  file: FileRecord;
  symbols: SymbolRecord[];
  graphScore: number;
  isDirectDependency: boolean;
  recencyBoost: number;
  sourceType: "path" | "symbol" | "graph" | "test" | "git" | "rule" | "keyword";
}

export class CandidateGenerator {
  private db: DatabaseManager;
  private config: ContextPilotConfig;

  constructor(db: DatabaseManager, config: ContextPilotConfig) {
    this.db = db;
    this.config = config;
  }

  public generateCandidates(intent: PromptIntent): Map<number, CandidateItem> {
    const candidateMap = new Map<number, CandidateItem>();
    const seedFileIds: number[] = [];

    // Helper to add or update candidate
    const addCandidate = (
      file: FileRecord,
      sourceType: CandidateItem["sourceType"],
      recencyBoost: number = 0,
      graphScore: number = 0,
      isDirectDependency: boolean = false
    ) => {
      if (!file.id) return;
      const existing = candidateMap.get(file.id);
      if (!existing) {
        const symbols = this.db.getSymbolsForFile(file.id);
        candidateMap.set(file.id, {
          file,
          symbols,
          graphScore,
          isDirectDependency,
          recencyBoost,
          sourceType,
        });
      } else {
        if (graphScore > existing.graphScore) existing.graphScore = graphScore;
        if (recencyBoost > existing.recencyBoost) existing.recencyBoost = recencyBoost;
        if (isDirectDependency) existing.isDirectDependency = true;
      }
    };

    // 1. Exact Path Matches
    if (intent.paths.length > 0) {
      const pathFiles = this.db.findFilesByPathPatterns(intent.paths);
      for (const f of pathFiles) {
        addCandidate(f, "path");
        if (f.id) seedFileIds.push(f.id);
      }
    }

    // 2. Symbol Matches
    if (intent.symbols.length > 0) {
      const symbolRecords = this.db.findSymbolsByNames(intent.symbols);
      for (const s of symbolRecords) {
        const file = this.db.getFileByPath(s.path);
        if (file && file.id) {
          addCandidate(file, "symbol");
          if (!seedFileIds.includes(file.id)) seedFileIds.push(file.id);
        }
      }

      // Also substring symbol search
      const subFiles = this.db.findFilesBySymbolSubstrings(intent.symbols);
      for (const f of subFiles) {
        addCandidate(f, "symbol");
        if (f.id && !seedFileIds.includes(f.id)) seedFileIds.push(f.id);
      }
    }

    // 3. Keyword / Path Substring Matches
    if (intent.keywords.length > 0) {
      const keywordFiles = this.db.findFilesByPathPatterns(intent.keywords.slice(0, 5));
      for (const f of keywordFiles) {
        addCandidate(f, "keyword");
        if (f.id && seedFileIds.length < 5 && !seedFileIds.includes(f.id)) {
          seedFileIds.push(f.id);
        }
      }
    }

    // 4 & 5. Graph Traversal from Seed Files (bounded depth: maxDependencyDepth = 2)
    if (seedFileIds.length > 0) {
      const graph = this.buildInMemoryGraph();
      const traversal = new BoundedTraversal(graph);
      const traversalResult = traversal.traverse(seedFileIds, this.config.maxDependencyDepth);

      for (const [nodeId, res] of traversalResult.visited.entries()) {
        const node = graph.getNode(nodeId);
        if (node) {
          const file = this.db.getFileByPath(node.relativePath);
          if (file) {
            addCandidate(
              file,
              "graph",
              0,
              res.decayScore,
              res.depth === 1
            );
          }
        }
      }
    }

    // 6. Related Tests
    for (const seedId of seedFileIds) {
      const seedCandidate = candidateMap.get(seedId);
      if (seedCandidate && !seedCandidate.file.is_test) {
        const testFiles = this.db.getTestFilesForSource(seedCandidate.file.relative_path);
        for (const tf of testFiles) {
          addCandidate(tf, "test", 0, 0.7, true);
        }
      }
    }

    // 7. Recently Changed Files (Git activity)
    const recentGit = this.db.getRecentGitFiles(5);
    const now = Date.now();
    for (const rf of recentGit) {
      const ageHours = (now - rf.commit_time_ms) / (1000 * 60 * 60);
      const recencyBoost = ageHours < 24 ? 0.9 : ageHours < 168 ? 0.5 : 0.2;
      addCandidate(rf, "git", recencyBoost);
    }

    // 8. Project Rules (e.g. CLAUDE.md, architecture.md, README.md)
    const ruleFiles = this.db.findFilesByPathPatterns(["CLAUDE.md", "README.md", "architecture.md"]);
    for (const rf of ruleFiles) {
      addCandidate(rf, "rule", 0.1);
    }

    // If candidate map is empty (e.g. vague prompt), populate with top indexed files
    if (candidateMap.size === 0) {
      const all = this.db.getAllFiles().slice(0, 10);
      for (const f of all) {
        addCandidate(f, "keyword");
      }
    }

    return candidateMap;
  }

  private buildInMemoryGraph(): DependencyGraph {
    const graph = new DependencyGraph();
    const allFiles = this.db.getAllFiles();

    for (const f of allFiles) {
      if (f.id) {
        graph.addNode({
          id: f.id,
          relativePath: f.relative_path,
          isTest: f.is_test === 1,
          packageName: f.package_name || undefined,
        });
      }
    }

    const rawDb = this.db.getRawDb();
    if (rawDb) {
      const edges = rawDb.prepare("SELECT * FROM dependency_edges").all() as Array<{
        source_file_id: number;
        target_file_id: number;
        edge_type: string;
        weight: number;
      }>;

      for (const e of edges) {
        graph.addEdge({
          sourceId: e.source_file_id,
          targetId: e.target_file_id,
          edgeType: e.edge_type,
          weight: e.weight,
        });
      }
    }

    return graph;
  }
}
