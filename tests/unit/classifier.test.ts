import { describe, expect, it } from "vitest";
import { IntentClassifier } from "../../src/intent/classifier.js";
import { EntityExtractor } from "../../src/intent/entities.js";

describe("IntentClassifier & EntityExtractor", () => {
  it("classifies debug intent properly", () => {
    const intent = IntentClassifier.classify("Fix token expiration error in AuthProvider");
    expect(intent.action).toBe("debug");
    expect(intent.entities).toContain("AuthProvider");
    expect(intent.domains).toContain("auth");
  });

  it("classifies modify intent properly", () => {
    const intent = IntentClassifier.classify("Add Stripe webhook handler in billing service");
    expect(intent.action).toBe("modify");
    expect(intent.domains).toContain("billing");
  });

  it("classifies test intent properly", () => {
    const intent = IntentClassifier.classify("Run vitest unit tests for parser");
    expect(intent.action).toBe("test");
  });

  it("classifies explain intent properly", () => {
    const intent = IntentClassifier.classify("Explain how SQLite indexing and database migration work");
    expect(intent.action).toBe("explain");
    expect(intent.domains).toContain("database");
  });

  it("classifies refactor intent properly", () => {
    const intent = IntentClassifier.classify("Refactor and clean up the routing dispatcher");
    expect(intent.action).toBe("refactor");
    expect(intent.domains).toContain("routing");
  });

  it("extracts file paths correctly", () => {
    const paths = EntityExtractor.extractFilePaths("Check src/indexer/parser.ts and package.json");
    expect(paths).toContain("src/indexer/parser.ts");
    expect(paths).toContain("package.json");
  });

  it("extracts symbols and domains accurately", () => {
    const symbols = EntityExtractor.extractSymbols("Inspect TokenManager and parseSource method");
    expect(symbols).toContain("TokenManager");
    expect(symbols).toContain("parseSource");
  });
});
