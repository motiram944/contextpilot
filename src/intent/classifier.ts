import { EntityExtractor } from "./entities.js";

export type IntentAction = "read" | "debug" | "modify" | "test" | "explain" | "refactor" | "unknown";

export interface PromptIntent {
  action: IntentAction;
  entities: string[];
  domains: string[];
  paths: string[];
  symbols: string[];
  keywords: string[];
}

export class IntentClassifier {
  private static readonly DEBUG_KEYWORDS = [
    "fix", "bug", "issue", "error", "crash", "fail", "fails", "failing", "broken",
    "trace", "exception", "nullpointer", "undefined", "timeout", "regression", "patch",
  ];

  private static readonly MODIFY_KEYWORDS = [
    "add", "implement", "create", "build", "update", "integrate", "extend",
    "modify", "change", "support", "wire", "connect", "hook", "feature", "link", "associate",
  ];

  private static readonly TEST_KEYWORDS = [
    "test", "tests", "spec", "specs", "coverage", "benchmark", "assert", "mock", "stub", "vitest", "jest",
  ];

  private static readonly EXPLAIN_KEYWORDS = [
    "explain", "how does", "how do", "why", "what is", "overview", "document",
    "architecture", "understand", "walkthrough", "describe",
  ];

  private static readonly REFACTOR_KEYWORDS = [
    "refactor", "clean", "cleanup", "restructure", "optimize", "split", "extract",
    "simplify", "reorganize", "deprecate", "deduplicate",
  ];

  private static readonly READ_KEYWORDS = [
    "where is", "where are", "find", "locate", "show", "show me", "list", "read", "view", "inspect",
  ];

  public static classify(prompt: string): PromptIntent {
    const cleanPrompt = prompt.trim();
    const lower = cleanPrompt.toLowerCase();

    const paths = EntityExtractor.extractFilePaths(cleanPrompt);
    const symbols = EntityExtractor.extractSymbols(cleanPrompt);
    const domains = EntityExtractor.extractDomains(cleanPrompt);
    const keywords = EntityExtractor.extractKeywords(cleanPrompt);

    // Combine symbols and paths as primary target entities
    const entities = Array.from(new Set([...symbols, ...paths]));

    const action = this.determineAction(lower);

    return {
      action,
      entities,
      domains,
      paths,
      symbols,
      keywords,
    };
  }

  private static determineAction(lowerPrompt: string): IntentAction {
    if (this.matchesAny(lowerPrompt, this.DEBUG_KEYWORDS)) return "debug";
    if (this.matchesAny(lowerPrompt, this.MODIFY_KEYWORDS)) return "modify";
    if (this.matchesAny(lowerPrompt, this.REFACTOR_KEYWORDS)) return "refactor";
    if (this.matchesAny(lowerPrompt, this.TEST_KEYWORDS)) return "test";
    if (this.matchesAny(lowerPrompt, this.EXPLAIN_KEYWORDS)) return "explain";
    if (this.matchesAny(lowerPrompt, this.READ_KEYWORDS)) return "read";
    return "unknown";
  }

  private static matchesAny(text: string, keywords: string[]): boolean {
    for (const kw of keywords) {
      if (kw.includes(" ")) {
        if (text.includes(kw)) return true;
      } else {
        const regex = new RegExp(`\\b${kw}\\b`, "i");
        if (regex.test(text)) return true;
      }
    }
    return false;
  }
}
