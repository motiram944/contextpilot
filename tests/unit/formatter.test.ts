import { describe, expect, it } from "vitest";
import { ContextPacketFormatter } from "../../src/context/formatter.js";
import { DatabaseManager } from "../../src/storage/database.js";

describe("ContextPacketFormatter", () => {
  it("formats valid <CONTEXT_PILOT> XML envelope with sections", () => {
    const db = new DatabaseManager(".test_db_" + Date.now());

    const intent = {
      action: "debug" as const,
      entities: ["AuthProvider"],
      domains: ["auth"],
      paths: ["src/auth/provider.ts"],
      symbols: ["AuthProvider"],
      keywords: ["token", "auth"],
    };

    const budget = {
      selectedFiles: [
        {
          rankedResult: {
            candidate: {
              file: {
                id: 1,
                path: "src/auth/provider.ts",
                relative_path: "src/auth/provider.ts",
                language: "typescript",
                size_bytes: 1000,
                hash: "xyz",
                mtime_ms: Date.now(),
                is_test: 0,
                indexed_at: Date.now(),
              },
              symbols: [
                { file_id: 1, name: "AuthProvider", kind: "class", line_start: 1, line_end: 40, is_exported: 1, signature: "class AuthProvider" }
              ],
              graphScore: 1.0,
              isDirectDependency: false,
              recencyBoost: 0,
              sourceType: "symbol" as const,
            },
            explanation: {
              path: "src/auth/provider.ts",
              relativePath: "src/auth/provider.ts",
              score: 0.95,
              reasons: ["exact symbol match"],
              breakdown: {} as any,
            }
          },
          relativePath: "src/auth/provider.ts",
          isSummarized: false,
          contentOrSummary: "export class AuthProvider {}",
          estimatedTokens: 20,
        }
      ],
      totalTokens: 350,
      totalFiles: 1,
      exhaustedBudget: false,
    };

    const packet = ContextPacketFormatter.formatPacket(intent, budget, db);

    expect(packet.startsWith("<CONTEXT_PILOT>")).toBe(true);
    expect(packet.endsWith("</CONTEXT_PILOT>")).toBe(true);
    expect(packet).toContain("Task classification:");
    expect(packet).toContain("Relevant architecture:");
    expect(packet).toContain("Relevant files:");
    expect(packet).toContain("Relevant symbols:");
    expect(packet).toContain("Project constraints:");

    db.close();
  });
});
