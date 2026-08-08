const STOP_WORDS = new Set([
  "a", "about", "above", "after", "again", "against", "all", "am", "an", "and", "any", "are", "aren't",
  "as", "at", "be", "because", "been", "before", "being", "below", "between", "both", "but", "by",
  "can", "can't", "cannot", "could", "couldn't", "did", "didn't", "do", "does", "doesn't", "doing",
  "don't", "down", "during", "each", "few", "for", "from", "further", "had", "hadn't", "has", "hasn't",
  "have", "haven't", "having", "he", "he'd", "he'll", "he's", "her", "here", "here's", "hers", "herself",
  "him", "himself", "his", "how", "how's", "i", "i'd", "i'll", "i'm", "i've", "if", "in", "into", "is",
  "isn't", "it", "it's", "its", "itself", "let's", "me", "more", "most", "mustn't", "my", "myself",
  "no", "nor", "not", "of", "off", "on", "once", "only", "or", "other", "ought", "our", "ours",
  "ourselves", "out", "over", "own", "same", "shan't", "she", "she'd", "she'll", "she's", "should",
  "shouldn't", "so", "some", "such", "than", "that", "that's", "the", "their", "theirs", "them",
  "themselves", "then", "there", "there's", "these", "they", "they'd", "they'll", "they're", "they've",
  "this", "those", "through", "to", "too", "under", "until", "up", "very", "was", "wasn't", "we",
  "we'd", "we'll", "we're", "we've", "were", "weren't", "what", "what's", "when", "when's", "where",
  "where's", "which", "while", "who", "who's", "whom", "why", "why's", "with", "won't", "would",
  "wouldn't", "you", "you'd", "you'll", "you're", "you've", "your", "yours", "yourself", "yourselves",
  "please", "help", "want", "need", "make", "create", "show", "tell", "check", "fix", "update", "claude",
]);

const DOMAIN_PATTERNS: Record<string, string[]> = {
  auth: ["auth", "login", "jwt", "token", "session", "oauth", "password", "guard", "permission", "user", "credential"],
  billing: ["billing", "subscription", "invoice", "stripe", "payment", "checkout", "pricing", "plan"],
  database: ["database", "sqlite", "sql", "postgres", "db", "migration", "schema", "table", "query", "record", "repository", "orm"],
  api: ["api", "route", "endpoint", "controller", "handler", "request", "response", "rest", "graphql", "http"],
  routing: ["router", "routing", "route", "navigation", "navigator", "link", "dispatch", "hook"],
  indexer: ["indexer", "scanner", "parser", "ast", "symbol", "token", "tree-sitter"],
  retrieval: ["retrieval", "ranker", "candidate", "relevance", "scoring", "embedding", "search", "packet"],
  ui: ["ui", "component", "button", "modal", "css", "style", "page", "layout", "view", "theme", "render"],
  cache: ["cache", "redis", "memo", "lru", "storage", "session"],
  test: ["test", "spec", "vitest", "jest", "mock", "fixture", "benchmark", "e2e", "unit"],
};

export class EntityExtractor {
  public static extractFilePaths(prompt: string): string[] {
    const paths: string[] = [];

    // Match file paths like src/foo/bar.ts, package.json, vitest.config.ts, etc.
    const pathRegex = /\b(?:[a-zA-Z0-9_.-]+[\\/])*[a-zA-Z0-9_.-]+\.(?:ts|tsx|js|jsx|mjs|cjs|json|md|sql|py|go|rs|css|html|yaml|yml)\b/gi;
    const matches = prompt.match(pathRegex) || [];

    for (const m of matches) {
      const clean = m.trim().replace(/^['"`]|['"`]$/g, "");
      if (!paths.includes(clean)) {
        paths.push(clean);
      }
    }

    return paths;
  }

  public static extractSymbols(prompt: string): string[] {
    const symbols: string[] = [];

    // Match PascalCase words (e.g. AuthProvider, DatabaseManager, IntentClassifier)
    const pascalRegex = /\b[A-Z][a-zA-Z0-9_$]+\b/g;
    const pascalMatches = prompt.match(pascalRegex) || [];
    for (const p of pascalMatches) {
      if (p.length > 2 && !symbols.includes(p) && !STOP_WORDS.has(p.toLowerCase())) {
        symbols.push(p);
      }
    }

    // Match multi-word phrases that resemble PascalCase (e.g. "intent classifier" -> "IntentClassifier")
    const words = prompt.split(/\s+/).filter((w) => w.length > 2 && !STOP_WORDS.has(w.toLowerCase()));
    for (let i = 0; i < words.length - 1; i++) {
      const combined = `${words[i].charAt(0).toUpperCase()}${words[i].slice(1)}${words[i + 1].charAt(0).toUpperCase()}${words[i + 1].slice(1)}`.replace(/[^a-zA-Z0-9]/g, "");
      if (combined.length > 4 && !symbols.includes(combined)) {
        symbols.push(combined);
      }
    }

    // Match camelCase words (e.g. parseSource, upsertFile, handlePrompt)
    const camelRegex = /\b[a-z]+[A-Z0-9][a-zA-Z0-9_$]*\b/g;
    const camelMatches = prompt.match(camelRegex) || [];
    for (const c of camelMatches) {
      if (c.length > 3 && !symbols.includes(c) && !STOP_WORDS.has(c.toLowerCase())) {
        symbols.push(c);
      }
    }

    return symbols;
  }

  public static extractDomains(prompt: string): string[] {
    const lower = prompt.toLowerCase();
    const matchedDomains: string[] = [];

    for (const [domain, keywords] of Object.entries(DOMAIN_PATTERNS)) {
      for (const kw of keywords) {
        if (new RegExp(`\\b${kw}\\b`, "i").test(lower)) {
          if (!matchedDomains.includes(domain)) {
            matchedDomains.push(domain);
          }
          break;
        }
      }
    }

    return matchedDomains;
  }

  public static extractKeywords(prompt: string): string[] {
    const tokens = prompt
      .toLowerCase()
      .replace(/[^a-z0-9_$-]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length > 2 && !STOP_WORDS.has(t));

    return Array.from(new Set(tokens));
  }
}
