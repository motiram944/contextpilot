import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export interface RankingWeights {
  semanticMatch: number;
  symbolMatch: number;
  dependencyScore: number;
  pathScore: number;
  testRelevance: number;
  recencyScore: number;
  domainScore: number;
  sizePenalty: number;
}

export interface ContextPilotConfig {
  maxContextTokens: number;
  maxFiles: number;
  maxDependencyDepth: number;
  minRelevanceScore: number;
  weights: RankingWeights;
  telemetry: boolean;
  ignorePatterns: string[];
  databaseDir: string;
  maxFileSizeKb: number;
  timeoutMs: number;
  debug: boolean;
}

export const DEFAULT_WEIGHTS: RankingWeights = {
  semanticMatch: 0.30,
  symbolMatch: 0.20,
  dependencyScore: 0.20,
  pathScore: 0.10,
  testRelevance: 0.08,
  recencyScore: 0.07,
  domainScore: 0.05,
  sizePenalty: 0.05,
};

export const DEFAULT_IGNORE_PATTERNS: string[] = [
  "node_modules",
  ".git",
  "dist",
  "build",
  "coverage",
  ".cache",
  ".tmp",
  ".env",
  ".env.*",
  "*.pem",
  "*.key",
  "credentials*",
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  ".DS_Store",
  "*.min.js",
  "*.map",
  ".contextpilot"
];

export const DEFAULT_CONFIG: ContextPilotConfig = {
  maxContextTokens: 4000,
  maxFiles: 8,
  maxDependencyDepth: 2,
  minRelevanceScore: 0.35,
  weights: DEFAULT_WEIGHTS,
  telemetry: false,
  ignorePatterns: DEFAULT_IGNORE_PATTERNS,
  databaseDir: ".contextpilot",
  maxFileSizeKb: 500,
  timeoutMs: 350,
  debug: process.env.CONTEXTPILOT_DEBUG === "1",
};

/**
 * Loads project configuration merged with project .contextpilotrc.json or environment variables.
 */
export function loadConfig(projectRoot: string = process.cwd()): ContextPilotConfig {
  let customConfig: Partial<ContextPilotConfig> = {};

  const configFiles = [
    join(projectRoot, ".contextpilotrc.json"),
    join(projectRoot, ".contextpilot.json"),
  ];

  for (const configFile of configFiles) {
    if (existsSync(configFile)) {
      try {
        const raw = readFileSync(configFile, "utf-8");
        customConfig = JSON.parse(raw);
        break;
      } catch {
        // Fail open - continue with default config
      }
    }
  }

  // Plugin data directory resolution (${CLAUDE_PLUGIN_DATA} or .contextpilot in project root)
  const pluginDataEnv = process.env.CLAUDE_PLUGIN_DATA;
  const databaseDir = pluginDataEnv && existsSync(pluginDataEnv)
    ? pluginDataEnv
    : customConfig.databaseDir || join(projectRoot, ".contextpilot");

  return {
    ...DEFAULT_CONFIG,
    ...customConfig,
    databaseDir,
    weights: {
      ...DEFAULT_WEIGHTS,
      ...(customConfig.weights || {}),
    },
    ignorePatterns: Array.from(
      new Set([
        ...DEFAULT_IGNORE_PATTERNS,
        ...(customConfig.ignorePatterns || []),
      ])
    ),
    telemetry: false, // Strict privacy guarantee
  };
}
