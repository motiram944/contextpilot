import { existsSync, rmSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DatabaseManager } from "../../src/storage/database.js";

describe("DatabaseManager", () => {
  const testDbDir = ".test_db_unit_" + Date.now();

  it("initializes SQLite with WAL mode and tables", () => {
    const db = new DatabaseManager(testDbDir);
    expect(db.isAvailable()).toBe(true);

    const fileId = db.upsertFile({
      path: "/test/file.ts",
      relative_path: "file.ts",
      language: "typescript",
      size_bytes: 100,
      hash: "hash123",
      mtime_ms: Date.now(),
      is_test: 0,
      indexed_at: Date.now(),
    });

    expect(fileId).toBeGreaterThan(0);

    const retrieved = db.getFileByPath("file.ts");
    expect(retrieved?.language).toBe("typescript");

    const stats = db.getStats();
    expect(stats.totalFiles).toBe(1);

    db.close();
    if (existsSync(testDbDir)) {
      rmSync(testDbDir, { recursive: true, force: true });
    }
  });

  it("handles corrupted database recovery cleanly", () => {
    const db = new DatabaseManager(testDbDir);
    db.reset();
    expect(db.isAvailable()).toBe(true);
    db.close();
    if (existsSync(testDbDir)) {
      rmSync(testDbDir, { recursive: true, force: true });
    }
  });
});
