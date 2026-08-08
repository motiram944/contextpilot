import { describe, expect, it } from "vitest";
import { DEFAULT_WEIGHTS } from "../../src/config/config.js";
import { IntentClassifier } from "../../src/intent/classifier.js";
import { DeterministicRanker } from "../../src/retrieval/ranker.js";
import { RelevanceCalculator } from "../../src/retrieval/relevance.js";
import type { FileRecord, SymbolRecord } from "../../src/storage/database.js";

describe("RelevanceCalculator & DeterministicRanker", () => {
  const file: FileRecord = {
    id: 1,
    path: "/project/src/auth/auth-provider.ts",
    relative_path: "src/auth/auth-provider.ts",
    language: "typescript",
    size_bytes: 2048,
    hash: "abc123hash",
    mtime_ms: Date.now(),
    is_test: 0,
    ast_summary: "Symbols: class AuthProvider, verifyToken",
    indexed_at: Date.now(),
  };

  const symbols: SymbolRecord[] = [
    { file_id: 1, name: "AuthProvider", kind: "class", line_start: 1, line_end: 50, is_exported: 1 },
    { file_id: 1, name: "verifyToken", kind: "function", line_start: 20, line_end: 35, is_exported: 1 },
  ];

  it("calculates high score for exact symbol and domain matches", () => {
    const intent = IntentClassifier.classify("Fix token verification in AuthProvider");
    const breakdown = RelevanceCalculator.calculate(
      file,
      symbols,
      intent,
      0.8,
      true,
      0.9,
      DEFAULT_WEIGHTS
    );

    expect(breakdown.symbolMatch).toBe(1.0);
    expect(breakdown.domainScore).toBe(1.0);
    expect(breakdown.totalScore).toBeGreaterThan(0.5);
    expect(breakdown.reasons.some((r) => r.includes("exact symbol match"))).toBe(true);
  });

  it("ranks matching candidates in descending order with transparent explanations", () => {
    const ranker = new DeterministicRanker({
      maxContextTokens: 4000,
      maxFiles: 8,
      maxDependencyDepth: 2,
      minRelevanceScore: 0.4,
      weights: DEFAULT_WEIGHTS,
      telemetry: false,
      ignorePatterns: [],
      databaseDir: ".contextpilot",
      maxFileSizeKb: 500,
      timeoutMs: 300,
      debug: false,
    });

    const candidates = new Map();
    candidates.set(1, {
      file,
      symbols,
      graphScore: 0.8,
      isDirectDependency: true,
      recencyBoost: 0.9,
      sourceType: "symbol",
    });

    const intent = IntentClassifier.classify("Fix AuthProvider");
    const ranked = ranker.rank(candidates, intent);

    expect(ranked.length).toBe(1);
    expect(ranked[0].explanation.score).toBeGreaterThan(0.5);
    expect(ranked[0].explanation.reasons.length).toBeGreaterThan(0);
  });
});
