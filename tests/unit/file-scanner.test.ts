import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "../../src/config/config.js";
import { FileScanner } from "../../src/indexer/file-scanner.js";

describe("FileScanner", () => {
  it("ignores node_modules, .git, and security files like .env", () => {
    const scanner = new FileScanner(process.cwd(), DEFAULT_CONFIG);

    expect(scanner.shouldIgnore("node_modules/lodash/index.js", "index.js")).toBe(true);
    expect(scanner.shouldIgnore(".git/config", "config")).toBe(true);
    expect(scanner.shouldIgnore(".env", ".env")).toBe(true);
    expect(scanner.shouldIgnore("certs/server.pem", "server.pem")).toBe(true);
    expect(scanner.shouldIgnore("src/auth/provider.ts", "provider.ts")).toBe(false);
  });
});
