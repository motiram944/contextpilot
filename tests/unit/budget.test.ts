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

  it("strictly caps token budget and never throws or interrupts when candidate files exceed limit", () => {
    const budgetManager = new BudgetManager({
      ...DEFAULT_CONFIG,
      maxContextTokens: 500,
      maxFiles: 5,
    });

    // Create 10 candidates that would normally take 10,000+ tokens
    const ranked: RankedResult[] = Array.from({ length: 10 }).map((_, i) => ({
      candidate: {
        file: {
          id: i + 1,
          path: "package.json",
          relative_path: `file_${i + 1}.ts`,
          language: "typescript",
          size_bytes: 20000,
          hash: `hash_${i}`,
          mtime_ms: Date.now(),
          is_test: 0,
          indexed_at: Date.now(),
        },
        symbols: [
          { file_id: i + 1, name: `Service_${i}`, kind: "class", line_start: 1, line_end: 200, is_exported: 1 }
        ],
        graphScore: 1.0,
        isDirectDependency: false,
        recencyBoost: 0,
        sourceType: "symbol",
      },
      explanation: {
        path: `file_${i + 1}.ts`,
        relativePath: `file_${i + 1}.ts`,
        score: 0.9 - i * 0.05,
        reasons: ["candidate file"],
        breakdown: {} as any,
      },
    }));

    // Must execute cleanly without error
    const allocation = budgetManager.allocate(ranked);

    // Total tokens must strictly stay within budget
    expect(allocation.totalTokens).toBeLessThanOrEqual(500);
    expect(allocation.selectedFiles.length).toBeLessThanOrEqual(5);
  });
});
