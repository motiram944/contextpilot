import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { loadConfig } from "../config/config.js";
import { ContextPacketBuilder } from "../context/packet-builder.js";
import { FeedbackCollector } from "../feedback/collector.js";
import { DatabaseManager } from "../storage/database.js";

interface ClaudeHookPayload {
  prompt?: string;
  user_prompt?: string;
  text?: string;
  message?: string;
  cwd?: string;
  project_dir?: string;
  workspace_roots?: string[];
  session_id?: string;
}

async function readStdin(): Promise<string> {
  return new Promise((resolve) => {
    let data = "";
    if (process.stdin.isTTY) {
      resolve("");
      return;
    }
    process.stdin.setEncoding("utf-8");
    process.stdin.on("data", (chunk) => {
      data += chunk;
    });
    process.stdin.on("end", () => {
      resolve(data);
    });
    process.stdin.on("error", () => {
      resolve("");
    });
    setTimeout(() => {
      resolve(data);
    }, 150);
  });
}

export async function handleUserPromptSubmit(): Promise<void> {
  const startTime = Date.now();

  try {
    // 1. Read stdin with timeout protection
    let rawInput = await readStdin();
    if (!rawInput) {
      try {
        rawInput = readFileSync(0, "utf-8");
      } catch {}
    }

    if (!rawInput || rawInput.trim().length === 0) {
      process.exit(0);
    }

    let payload: ClaudeHookPayload = {};
    try {
      payload = JSON.parse(rawInput);
    } catch {
      // If plain text prompt received directly
      payload = { prompt: rawInput.trim() };
    }

    const prompt = (payload.prompt || payload.user_prompt || payload.text || payload.message || "").trim();
    if (!prompt) {
      process.exit(0);
    }

    // 2. Determine Project Directory
    const projectRoot = resolve(
      payload.cwd ||
      payload.project_dir ||
      (payload.workspace_roots && payload.workspace_roots[0]) ||
      process.cwd()
    );

    // 3. Load Config & SQLite Database
    const config = loadConfig(projectRoot);
    const db = new DatabaseManager(join(projectRoot, config.databaseDir));

    if (!db.isAvailable()) {
      // Fail open
      process.exit(0);
    }

    // 4. Build Adaptive Context Packet
    const packetBuilder = new ContextPacketBuilder(config, db);
    const result = packetBuilder.buildPacket(prompt);

    // 5. Record feedback event
    try {
      const feedback = new FeedbackCollector(db);
      const predicted = result.budget.selectedFiles.map((f) => f.relativePath);
      feedback.recordPrediction(prompt, predicted);
    } catch {}

    const totalDuration = Date.now() - startTime;

    // 6. Return Structured Hook Output
    // Claude Code Hook JSON output schema:
    const output = {
      additionalContext: result.packet,
      hookSpecificOutput: {
        packet: result.packet,
        action: result.intent.action,
        selectedFiles: result.budget.selectedFiles.map((f) => f.relativePath),
        tokenCount: result.budget.totalTokens,
        durationMs: totalDuration,
        confidence: result.confidence,
      },
    };

    // Output JSON to stdout
    process.stdout.write(JSON.stringify(output) + "\n");
    process.exit(0);
  } catch (err) {
    // CRITICAL: Fail open on ANY unexpected error
    process.exit(0);
  }
}

// Execute immediately if run directly as script
handleUserPromptSubmit().catch(() => process.exit(0));
