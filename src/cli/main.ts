#!/usr/bin/env node
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { loadConfig } from "../config/config.js";
import { ContextPacketBuilder } from "../context/packet-builder.js";
import { FeedbackEvaluator } from "../feedback/evaluator.js";
import { Indexer } from "../indexer/indexer.js";
import { DatabaseManager } from "../storage/database.js";

export async function runCli(args: string[]): Promise<void> {
  const command = args[0] || "status";
  const projectRoot = process.cwd();
  const config = loadConfig(projectRoot);
  const db = new DatabaseManager(config.databaseDir);

  switch (command) {
    case "index": {
      const isForce = args.includes("--force") || args.includes("-f");
      console.log(`[ContextPilot] Indexing repository: ${projectRoot}`);
      const indexer = new Indexer(projectRoot, config, db);
      const res = indexer.runIndex(isForce);
      console.log(`[ContextPilot] Indexed ${res.indexedFiles} new, ${res.updatedFiles} updated, ${res.removedFiles} removed in ${res.durationMs}ms.`);
      console.log(`[ContextPilot] Total tracked files: ${res.totalFiles}`);
      break;
    }

    case "status": {
      const stats = db.getStats();
      const feedback = new FeedbackEvaluator(db).getAggregateMetrics();

      console.log("=========================================");
      console.log("         ContextPilot Status             ");
      console.log("=========================================");
      console.log(`Project Root:     ${projectRoot}`);
      console.log(`Database Path:    ${stats.databasePath}`);
      console.log(`Indexed Files:    ${stats.totalFiles}`);
      console.log(`Extracted Symbols:${stats.totalSymbols}`);
      console.log(`Resolved Imports: ${stats.totalImports}`);
      console.log(`Dependency Edges: ${stats.totalEdges}`);
      console.log(`Last Indexed:     ${stats.lastIndexed || "never"}`);
      console.log("-----------------------------------------");
      console.log(`Token Budget:     ${config.maxContextTokens} tokens (max ${config.maxFiles} files)`);
      console.log(`Max Graph Depth:  ${config.maxDependencyDepth} hops`);
      console.log(`Min Relevance:    ${config.minRelevanceScore}`);
      console.log(`Telemetry:        ${config.telemetry ? "enabled" : "disabled (privacy guaranteed)"}`);
      console.log("-----------------------------------------");
      console.log(`Feedback Events:  ${feedback.totalEvents}`);
      console.log(`Routing Hit Rate: ${(feedback.hitRate * 100).toFixed(1)}%`);
      console.log("=========================================");
      break;
    }

    case "explain": {
      const query = args.slice(1).filter((a) => !a.startsWith("-")).join(" ");
      if (!query) {
        console.error("Usage: contextpilot explain \"<prompt or query>\"");
        process.exit(1);
      }

      console.log(`\nAnalyzing prompt: "${query}"\n`);
      const builder = new ContextPacketBuilder(config, db);
      const result = builder.buildPacket(query);

      console.log("=== Classification ===");
      console.log(`Action:   ${result.intent.action}`);
      console.log(`Entities: ${result.intent.entities.join(", ") || "none"}`);
      console.log(`Domains:  ${result.intent.domains.join(", ") || "none"}`);
      console.log(`Paths:    ${result.intent.paths.join(", ") || "none"}`);
      console.log(`Symbols:  ${result.intent.symbols.join(", ") || "none"}`);
      console.log(`Latency:  ${result.durationMs}ms`);
      console.log(`Confidence: ${(result.confidence * 100).toFixed(0)}%\n`);

      console.log("=== Ranked Context Candidates ===");
      if (result.ranked.length === 0) {
        console.log("No files met the minimum relevance threshold.");
      } else {
        for (const item of result.ranked) {
          const exp = item.explanation;
          console.log(`• ${exp.relativePath} (Score: ${exp.score.toFixed(3)})`);
          console.log(`  Breakdown: semantic=${exp.breakdown.semanticMatch.toFixed(2)}, symbol=${exp.breakdown.symbolMatch.toFixed(2)}, dep=${exp.breakdown.dependencyScore.toFixed(2)}, path=${exp.breakdown.pathScore.toFixed(2)}, test=${exp.breakdown.testRelevance.toFixed(2)}, recency=${exp.breakdown.recencyScore.toFixed(2)}`);
          console.log(`  Reasons:   ${exp.reasons.join(", ")}`);
        }
      }

      console.log("\n=== Injected Context Packet ===");
      console.log(result.packet);
      break;
    }

    case "reset": {
      console.log("[ContextPilot] Resetting project database...");
      db.reset();
      console.log("[ContextPilot] Database reset successfully.");
      break;
    }

    case "doctor": {
      console.log("=========================================");
      console.log("         ContextPilot Doctor             ");
      console.log("=========================================");

      // 1. Node.js version
      const nodeVer = process.version;
      const majorVer = parseInt(nodeVer.replace("v", "").split(".")[0], 10);
      const nodeOk = majorVer >= 18;
      console.log(`[${nodeOk ? "OK" : "FAIL"}] Node.js version: ${nodeVer} (requires >= 18.0.0)`);

      // 2. Claude Plugin descriptors
      const pluginJson = resolve(projectRoot, ".claude-plugin", "plugin.json");
      const hooksJson = resolve(projectRoot, "hooks", "hooks.json");
      const pluginOk = existsSync(pluginJson) && existsSync(hooksJson);
      console.log(`[${pluginOk ? "OK" : "FAIL"}] Claude Code plugin descriptors found`);

      // 3. Project Root & Git
      const gitDir = resolve(projectRoot, ".git");
      const isGit = existsSync(gitDir);
      console.log(`[${isGit ? "OK" : "WARN"}] Git repository: ${isGit ? "active" : "not a git repository"}`);

      // 4. SQLite Database integrity
      const isDbOk = db.isAvailable();
      console.log(`[${isDbOk ? "OK" : "FAIL"}] SQLite database engine: ${isDbOk ? "healthy" : "unavailable"}`);

      // 5. Index Stats
      const stats = db.getStats();
      console.log(`[INFO] Indexed files count: ${stats.totalFiles}`);

      // 6. Hook Script Executability
      const scriptPath = resolve(projectRoot, "scripts", "contextpilot.mjs");
      const scriptOk = existsSync(scriptPath);
      console.log(`[${scriptOk ? "OK" : "FAIL"}] Plugin entry script: ${scriptPath}`);

      console.log("=========================================");
      if (nodeOk && pluginOk && isDbOk && scriptOk) {
        console.log("ContextPilot is healthy and ready for Claude Code!");
      } else {
        console.log("Issues detected. Please review the items marked with [FAIL].");
      }
      break;
    }

    default:
      console.log(`
Usage: contextpilot <command> [options]

Commands:
  index [--force]       Index or re-index the project repository
  status                Display repository graph status and token statistics
  explain "<prompt>"    Show ranked candidate breakdown for a given prompt
  reset                 Reset local SQLite database cache
  doctor                Run environment and plugin diagnostics
`);
      break;
  }
}

// Execute if run as script or binary
if (process.argv[1] && (process.argv[1].includes("main.js") || process.argv[1].includes("main.ts") || process.argv[1].includes("contextpilot"))) {
  runCli(process.argv.slice(2)).catch((err) => {
    console.error("CLI Error:", err.message);
    process.exit(1);
  });
}
