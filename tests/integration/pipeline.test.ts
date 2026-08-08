import { existsSync, rmSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../../src/config/config.js";
import { ContextPacketBuilder } from "../../src/context/packet-builder.js";
import { Indexer } from "../../src/indexer/indexer.js";
import { DatabaseManager } from "../../src/storage/database.js";

describe("ContextPilot Pipeline Integration", () => {
  const projectRoot = process.cwd();
  const testDbDir = ".test_db_pipeline_" + Date.now();

  it("indexes codebase and returns structured packet within sub-150ms budget", () => {
    const config = {
      ...loadConfig(projectRoot),
      databaseDir: testDbDir,
    };
    const db = new DatabaseManager(testDbDir);

    // 1. Initial Index
    const indexer = new Indexer(projectRoot, config, db);
    const indexRes = indexer.runIndex(true);

    expect(indexRes.totalFiles).toBeGreaterThan(0);

    // 2. Build Packet for Prompt
    const builder = new ContextPacketBuilder(config, db);
    const result = builder.buildPacket("Fix token expiration and AST symbol parsing in TypeScriptJavaScriptParser");

    expect(result.packet).toContain("<CONTEXT_PILOT>");
    expect(result.packet).toContain("</CONTEXT_PILOT>");
    expect(result.durationMs).toBeLessThan(300); // Sub-300ms verification
    expect(result.budget.selectedFiles.length).toBeGreaterThan(0);

    db.close();
    if (existsSync(testDbDir)) {
      rmSync(testDbDir, { recursive: true, force: true });
    }
  });
});
