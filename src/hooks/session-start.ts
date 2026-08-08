import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { loadConfig } from "../config/config.js";
import { Indexer } from "../indexer/indexer.js";
import { DatabaseManager } from "../storage/database.js";

export async function handleSessionStart(): Promise<void> {
  try {
    let rawInput = "";
    try {
      rawInput = readFileSync(0, "utf-8");
    } catch {}

    let payload: Record<string, any> = {};
    if (rawInput && rawInput.trim()) {
      try {
        payload = JSON.parse(rawInput);
      } catch {}
    }

    const projectRoot = resolve(
      payload.cwd ||
      payload.project_dir ||
      (payload.workspace_roots && payload.workspace_roots[0]) ||
      process.cwd()
    );

    const config = loadConfig(projectRoot);
    const db = new DatabaseManager(join(projectRoot, config.databaseDir));

    if (db.isAvailable()) {
      const stats = db.getStats();
      if (stats.totalFiles === 0) {
        // Initial quick indexing
        const indexer = new Indexer(projectRoot, config, db);
        indexer.runIndex(false);
      }
    }

    process.exit(0);
  } catch {
    // Strict fail open
    process.exit(0);
  }
}

handleSessionStart().catch(() => process.exit(0));
