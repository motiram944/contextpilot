import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../../src/config/config.js";
import { ContextPacketBuilder } from "../../src/context/packet-builder.js";
import { FileScanner } from "../../src/indexer/file-scanner.js";
import { Indexer } from "../../src/indexer/indexer.js";
import { DatabaseManager } from "../../src/storage/database.js";

describe("ContextPilot Edge Cases & Robustness", () => {
  const edgeDir = join(process.cwd(), ".test_edge_cases_" + Date.now());

  it("handles empty repository without crashing", () => {
    mkdirSync(edgeDir, { recursive: true });
    const config = { ...loadConfig(edgeDir), databaseDir: join(edgeDir, ".db") };
    const db = new DatabaseManager(config.databaseDir);
    const indexer = new Indexer(edgeDir, config, db);

    const res = indexer.runIndex();
    expect(res.totalFiles).toBe(0);

    const builder = new ContextPacketBuilder(config, db);
    const result = builder.buildPacket("Find any file in empty repo");
    expect(result.packet).toContain("<CONTEXT_PILOT>");
    expect(result.budget.selectedFiles.length).toBe(0);

    db.close();
    rmSync(edgeDir, { recursive: true, force: true });
  });

  it("detects monorepo structure with nested packages", () => {
    mkdirSync(join(edgeDir, "packages", "pkg-a"), { recursive: true });
    writeFileSync(join(edgeDir, "packages", "pkg-a", "package.json"), JSON.stringify({ name: "@corp/pkg-a" }));

    const config = loadConfig(edgeDir);
    const scanner = new FileScanner(edgeDir, config);
    const monorepo = scanner.getMonorepoInfo();

    expect(monorepo.packages.some((p) => p.name === "@corp/pkg-a")).toBe(true);

    rmSync(edgeDir, { recursive: true, force: true });
  });

  it("recovers from corrupted index database file gracefully", () => {
    mkdirSync(edgeDir, { recursive: true });
    const dbPath = join(edgeDir, "index.db");
    writeFileSync(dbPath, "NOT A VALID SQLITE DATABASE FILE - CORRUPTED HEADER");

    // Initializing DatabaseManager on corrupted file should recover cleanly
    const db = new DatabaseManager(edgeDir);
    expect(db.isAvailable()).toBe(true);
    const stats = db.getStats();
    expect(stats.totalFiles).toBe(0);

    db.close();
    rmSync(edgeDir, { recursive: true, force: true });
  });
});
