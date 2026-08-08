import type { ContextPilotConfig } from "../config/config.js";
import type { PromptIntent } from "../intent/classifier.js";
import type { CandidateItem } from "./candidate-generator.js";
import { RelevanceCalculator, type RetrievalExplanation } from "./relevance.js";

export interface RankedResult {
  candidate: CandidateItem;
  explanation: RetrievalExplanation;
}

export class DeterministicRanker {
  private config: ContextPilotConfig;

  constructor(config: ContextPilotConfig) {
    this.config = config;
  }

  public rank(candidates: Map<number, CandidateItem>, intent: PromptIntent): RankedResult[] {
    const scoredList: RankedResult[] = [];

    for (const item of candidates.values()) {
      const breakdown = RelevanceCalculator.calculate(
        item.file,
        item.symbols,
        intent,
        item.graphScore,
        item.isDirectDependency,
        item.recencyBoost,
        this.config.weights
      );

      const explanation: RetrievalExplanation = {
        path: item.file.path,
        relativePath: item.file.relative_path,
        score: Number(breakdown.totalScore.toFixed(3)),
        reasons: breakdown.reasons,
        breakdown,
      };

      scoredList.push({
        candidate: item,
        explanation,
      });
    }

    // Sort descending by score
    scoredList.sort((a, b) => b.explanation.score - a.explanation.score);

    // Filter by minRelevanceScore, ensuring top match is retained if scores exist
    const filtered = scoredList.filter((r) => r.explanation.score >= this.config.minRelevanceScore);

    if (filtered.length === 0 && scoredList.length > 0) {
      return scoredList.slice(0, 3);
    }

    return filtered;
  }
}
