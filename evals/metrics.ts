export interface EvaluationTaskResult {
  taskId: string;
  prompt: string;
  expectedFiles: string[];
  retrievedFiles: string[];
  precision: number;
  recall: number;
  latencyMs: number;
  tokenReductionPercent: number;
  passed: boolean;
}

export interface BenchmarkSummary {
  totalTasks: number;
  passedTasks: number;
  meanPrecision: number;
  meanRecall: number;
  meanLatencyMs: number;
  meanTokenReductionPercent: number;
  p95LatencyMs: number;
}

export class EvaluationMetrics {
  public static calculatePrecision(retrieved: string[], expected: string[]): number {
    if (retrieved.length === 0) return 0;
    const normRetrieved = retrieved.map((r) => r.toLowerCase());
    const normExpected = expected.map((e) => e.toLowerCase());

    let matches = 0;
    for (const r of normRetrieved) {
      if (normExpected.some((e) => r.includes(e) || e.includes(r))) {
        matches++;
      }
    }
    return Number((matches / retrieved.length).toFixed(3));
  }

  public static calculateRecall(retrieved: string[], expected: string[]): number {
    if (expected.length === 0) return 1.0;
    const normRetrieved = retrieved.map((r) => r.toLowerCase());
    const normExpected = expected.map((e) => e.toLowerCase());

    let matches = 0;
    for (const e of normExpected) {
      if (normRetrieved.some((r) => r.includes(e) || e.includes(r))) {
        matches++;
      }
    }
    return Number((matches / expected.length).toFixed(3));
  }

  public static calculateTokenReduction(repoTokens: number, contextTokens: number): number {
    if (repoTokens <= 0) return 0;
    const reduction = ((repoTokens - contextTokens) / repoTokens) * 100;
    return Number(Math.max(0, Math.min(100, reduction)).toFixed(1));
  }

  public static summarize(results: EvaluationTaskResult[]): BenchmarkSummary {
    if (results.length === 0) {
      return {
        totalTasks: 0,
        passedTasks: 0,
        meanPrecision: 0,
        meanRecall: 0,
        meanLatencyMs: 0,
        meanTokenReductionPercent: 0,
        p95LatencyMs: 0,
      };
    }

    const total = results.length;
    const passed = results.filter((r) => r.passed).length;
    const totalPrecision = results.reduce((acc, r) => acc + r.precision, 0);
    const totalRecall = results.reduce((acc, r) => acc + r.recall, 0);
    const totalLatency = results.reduce((acc, r) => acc + r.latencyMs, 0);
    const totalReduction = results.reduce((acc, r) => acc + r.tokenReductionPercent, 0);

    const latencies = results.map((r) => r.latencyMs).sort((a, b) => a - b);
    const p95Idx = Math.floor(latencies.length * 0.95);
    const p95Latency = latencies[p95Idx] || latencies[latencies.length - 1];

    return {
      totalTasks: total,
      passedTasks: passed,
      meanPrecision: Number((totalPrecision / total).toFixed(3)),
      meanRecall: Number((totalRecall / total).toFixed(3)),
      meanLatencyMs: Number((totalLatency / total).toFixed(1)),
      meanTokenReductionPercent: Number((totalReduction / total).toFixed(1)),
      p95LatencyMs: p95Latency,
    };
  }
}
