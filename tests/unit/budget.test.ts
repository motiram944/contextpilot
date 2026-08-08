import { describe, expect, it } from "vitest";
import { BudgetManager } from "../../src/budget/budget-manager.js";
import { DEFAULT_CONFIG } from "../../src/config/config.js";
import type { RankedResult } from "../../src/retrieval/ranker.js";

describe("BudgetManager", () => {
  it("enforces maxContextTokens and selects top ranked items within budget", () => {
    const budgetManager = new BudgetManager({
      ...DEFAULT_CONFIG,
      maxContextTokens: 1000,
      maxFiles: 2,
    });

    const ranked: RankedResult[] = [
      {
        candidate: {
          file: {
            id: 1,
            path: "package.json",
            relative_path: "package.json",
            language: "json",
            size_bytes: 500,
            hash: "abc",
            mtime_ms: Date.now(),
            is_test: 0,
            indexed_at: Date.now(),
          },
          symbols: [],
          graphScore: 1.0,
          isDirectDependency: false,
          recencyBoost: 0,
          sourceType: "path",
        },
        explanation: {
          path: "package.json",
          relativePath: "package.json",
          score: 0.95,
          reasons: ["exact match"],
          breakdown: {} as any,
        },
      },
    ];

    const allocation = budgetManager.allocate(ranked);
    expect(allocation.selectedFiles.length).toBe(1);
    expect(allocation.totalTokens).toBeLessThanOrEqual(1000);
  });
});
