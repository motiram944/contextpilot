import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig } from "../src/config/config.js";
import { ContextPacketBuilder } from "../src/context/packet-builder.js";
import { Indexer } from "../src/indexer/indexer.js";
import { DatabaseManager } from "../src/storage/database.js";
import { EvaluationMetrics, type EvaluationTaskResult } from "./metrics.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

interface BenchmarkTask {
  id: string;
  prompt: string;
  expectedFiles: string[];
}

export async function runBenchmark(): Promise<void> {
  const projectRoot = process.cwd();
  const candidatePaths = [
    join(projectRoot, "evals", "benchmark.json"),
    join(__dirname, "benchmark.json"),
    join(__dirname, "..", "..", "evals", "benchmark.json"),
  ];

  let rawData = "";
  for (const p of candidatePaths) {
    if (existsSync(p)) {
      rawData = readFileSync(p, "utf-8");
      break;
    }
  }

  if (!rawData) {
    throw new Error("Could not locate benchmark.json in project evals directory");
  }

  const tasks: BenchmarkTask[] = JSON.parse(rawData);

  console.log("==========================================================================");
  console.log(`  ContextPilot Benchmark Suite — Running ${tasks.length} Realistic Routing Tasks  `);
  console.log("==========================================================================\n");

  const config = loadConfig(projectRoot);
  const db = new DatabaseManager(config.databaseDir);

  // Ensure repository index is fresh
  const indexer = new Indexer(projectRoot, config, db);
  indexer.runIndex(false);

  const packetBuilder = new ContextPacketBuilder(config, db);
  const totalRepoFiles = db.getAllFiles();
  const repoEstimatedTokens = totalRepoFiles.reduce((acc, f) => acc + Math.ceil(f.size_bytes / 3.8), 0);

  const results: EvaluationTaskResult[] = [];

  for (const task of tasks) {
    const start = Date.now();
    const packetResult = packetBuilder.buildPacket(task.prompt);
    const latencyMs = Date.now() - start;

    const retrievedFiles = packetResult.budget.selectedFiles.map((f) => f.relativePath);
    const precision = EvaluationMetrics.calculatePrecision(retrievedFiles, task.expectedFiles);
    const recall = EvaluationMetrics.calculateRecall(retrievedFiles, task.expectedFiles);
    const reduction = EvaluationMetrics.calculateTokenReduction(repoEstimatedTokens, packetResult.budget.totalTokens);

    const passed = recall >= 0.5;

    results.push({
      taskId: task.id,
      prompt: task.prompt,
      expectedFiles: task.expectedFiles,
      retrievedFiles,
      precision,
      recall,
      latencyMs,
      tokenReductionPercent: reduction,
      passed,
    });

    const statusMark = passed ? "✓" : "✗";
    console.log(`[${statusMark}] ${task.id.padEnd(28)} | Recall: ${(recall * 100).toFixed(0)}% | Latency: ${latencyMs}ms | Reduction: ${reduction}%`);
  }

  const summary = EvaluationMetrics.summarize(results);

  console.log("\n==========================================================================");
  console.log("                       BENCHMARK SUMMARY RESULTS                          ");
  console.log("==========================================================================");
  console.log(`Tasks Evaluated:           ${summary.totalTasks}`);
  console.log(`Tasks Passed:              ${summary.passedTasks} / ${summary.totalTasks} (${((summary.passedTasks / summary.totalTasks) * 100).toFixed(1)}%)`);
  console.log(`Mean Recall @ Budget:      ${(summary.meanRecall * 100).toFixed(1)}%`);
  console.log(`Mean Precision @ Budget:   ${(summary.meanPrecision * 100).toFixed(1)}%`);
  console.log(`Mean Latency:              ${summary.meanLatencyMs}ms (target < 150ms)`);
  console.log(`P95 Latency:               ${summary.p95LatencyMs}ms`);
  console.log(`Mean Token Reduction:      ${summary.meanTokenReductionPercent}%`);
  console.log("==========================================================================\n");
}

if (process.argv[1] && (process.argv[1].endsWith("evals/runner.js") || process.argv[1].endsWith("evals/runner.ts"))) {
  runBenchmark().catch((err) => {
    console.error("Benchmark Error:", err);
    process.exit(1);
  });
}
