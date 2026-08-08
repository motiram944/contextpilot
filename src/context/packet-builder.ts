import { BudgetManager, type BudgetAllocation } from "../budget/budget-manager.js";
import type { ContextPilotConfig } from "../config/config.js";
import { IntentClassifier, type PromptIntent } from "../intent/classifier.js";
import { CandidateGenerator } from "../retrieval/candidate-generator.js";
import { DeterministicRanker, type RankedResult } from "../retrieval/ranker.js";
import type { DatabaseManager } from "../storage/database.js";
import { ContextPacketFormatter } from "./formatter.js";

export interface ContextPacketResult {
  packet: string;
  intent: PromptIntent;
  budget: BudgetAllocation;
  ranked: RankedResult[];
  durationMs: number;
  confidence: number;
}

export class ContextPacketBuilder {
  public readonly config: ContextPilotConfig;
  private db: DatabaseManager;
  private candidateGenerator: CandidateGenerator;
  private ranker: DeterministicRanker;
  private budgetManager: BudgetManager;

  constructor(config: ContextPilotConfig, db: DatabaseManager) {
    this.config = config;
    this.db = db;
    this.candidateGenerator = new CandidateGenerator(db, config);
    this.ranker = new DeterministicRanker(config);
    this.budgetManager = new BudgetManager(config);
  }

  public buildPacket(prompt: string): ContextPacketResult {
    const startTime = Date.now();

    // 1. Analyze Intent
    const intent = IntentClassifier.classify(prompt);

    // 2. Query Local Project Index & Generate Candidates
    const candidates = this.candidateGenerator.generateCandidates(intent);

    // 3. Deterministic Ranking
    const ranked = this.ranker.rank(candidates, intent);

    // 4. Context Budget Management
    const budget = this.budgetManager.allocate(ranked);

    // 5. Generate Compact Packet
    const packet = ContextPacketFormatter.formatPacket(intent, budget, this.db);

    const durationMs = Date.now() - startTime;

    // Confidence metric based on top score & candidates found
    const topScore = ranked[0]?.explanation.score || 0;
    const confidence = Number((Math.min(1.0, topScore * 0.8 + (budget.totalFiles > 0 ? 0.2 : 0))).toFixed(2));

    return {
      packet,
      intent,
      budget,
      ranked,
      durationMs,
      confidence,
    };
  }
}
