import type { RankingWeights } from "../config/config.js";
import type { PromptIntent } from "../intent/classifier.js";
import type { FileRecord, SymbolRecord } from "../storage/database.js";

export interface CandidateScoreBreakdown {
  semanticMatch: number;
  symbolMatch: number;
  dependencyScore: number;
  pathScore: number;
  testRelevance: number;
  recencyScore: number;
  domainScore: number;
  sizePenalty: number;
  totalScore: number;
  reasons: string[];
}

export interface RetrievalExplanation {
  path: string;
  relativePath: string;
  score: number;
  reasons: string[];
  breakdown: CandidateScoreBreakdown;
}

export class RelevanceCalculator {
  public static calculate(
    file: FileRecord,
    symbols: SymbolRecord[],
    intent: PromptIntent,
    dependencyScore: number,
    isDirectDependency: boolean,
    recencyBoost: number,
    weights: RankingWeights
  ): CandidateScoreBreakdown {
    const reasons: string[] = [];
    const lowerRelPath = file.relative_path.toLowerCase();

    // 1. Path Score (0.0 to 1.0)
    let pathScore = 0.0;
    for (const p of intent.paths) {
      const cleanP = p.replace(/\\/g, "/").toLowerCase();
      if (lowerRelPath === cleanP || lowerRelPath.endsWith(`/${cleanP}`)) {
        pathScore = 1.0;
        reasons.push(`exact path match: '${p}'`);
        break;
      } else if (lowerRelPath.includes(cleanP) || cleanP.includes(lowerRelPath)) {
        pathScore = Math.max(pathScore, 0.8);
        reasons.push(`path segment match: '${p}'`);
      }
    }
    if (pathScore === 0) {
      for (const kw of intent.keywords) {
        if (lowerRelPath.includes(kw)) {
          pathScore = Math.max(pathScore, 0.5);
          reasons.push(`path contains keyword: '${kw}'`);
        }
      }
    }

    // 2. Symbol Score (0.0 to 1.0)
    let symbolScore = 0.0;
    const fileSymbolNames = symbols.map((s) => s.name);
    for (const sym of intent.symbols) {
      const normSym = sym.toLowerCase().replace(/[^a-z0-9]/g, "");
      const match = fileSymbolNames.find((s) => s.toLowerCase().replace(/[^a-z0-9]/g, "") === normSym);
      if (match) {
        symbolScore = 1.0;
        reasons.push(`exact symbol match: '${match}'`);
        break;
      } else {
        const partial = fileSymbolNames.find((s) => {
          const sNorm = s.toLowerCase().replace(/[^a-z0-9]/g, "");
          return sNorm.includes(normSym) || normSym.includes(sNorm);
        });
        if (partial) {
          symbolScore = Math.max(symbolScore, 0.7);
          reasons.push(`symbol match: '${partial}'`);
        }
      }
    }

    // 3. Dependency Score (0.0 to 1.0)
    let depScore = Math.min(1.0, dependencyScore);
    if (isDirectDependency && depScore > 0) {
      reasons.push("direct dependency / caller of matched target");
    } else if (depScore > 0) {
      reasons.push("2-hop graph dependency relation");
    }

    // 4. Semantic / Keyword Match (0.0 to 1.0)
    let semanticMatch = 0.0;
    const astSummaryLower = (file.ast_summary || "").toLowerCase();
    let matchedKeywords = 0;
    for (const kw of intent.keywords) {
      if (astSummaryLower.includes(kw) || lowerRelPath.includes(kw)) {
        matchedKeywords++;
      }
    }
    if (intent.keywords.length > 0) {
      semanticMatch = Math.min(1.0, (matchedKeywords / Math.min(intent.keywords.length, 3)) * 0.9);
      if (semanticMatch > 0.2) {
        reasons.push(`semantic match: ${matchedKeywords} matching concept keywords`);
      }
    }

    // 5. Test Relevance (0.0 to 1.0)
    let testRelevance = 0.0;
    if (file.is_test) {
      if (intent.action === "test") {
        testRelevance = 1.0;
        reasons.push("relevant test file for test execution task");
      } else {
        testRelevance = 0.5;
        reasons.push("associated test suite");
      }
    }

    // 6. Recency Score (0.0 to 1.0)
    const recencyScore = Math.min(1.0, recencyBoost);
    if (recencyScore > 0.4) {
      reasons.push("recently modified file in Git history");
    }

    // 7. Domain Score (0.0 to 1.0)
    let domainScore = 0.0;
    for (const domain of intent.domains) {
      if (lowerRelPath.includes(domain) || astSummaryLower.includes(domain)) {
        domainScore = 1.0;
        reasons.push(`domain match: '${domain}' architectural area`);
        break;
      }
    }

    // 8. Size Penalty (0.0 to 0.2)
    // Files larger than 50KB get a modest penalty to favor compact, high-density files
    const sizeKb = file.size_bytes / 1024;
    const sizePenalty = sizeKb > 100 ? 0.08 : sizeKb > 50 ? 0.04 : 0.0;

    // Formula calculation:
    const totalScore =
      semanticMatch * weights.semanticMatch +
      symbolScore * weights.symbolMatch +
      depScore * weights.dependencyScore +
      pathScore * weights.pathScore +
      testRelevance * weights.testRelevance +
      recencyScore * weights.recencyScore +
      domainScore * weights.domainScore -
      sizePenalty * weights.sizePenalty;

    return {
      semanticMatch,
      symbolMatch: symbolScore,
      dependencyScore: depScore,
      pathScore,
      testRelevance,
      recencyScore,
      domainScore,
      sizePenalty,
      totalScore: Math.max(0, Math.min(1.0, totalScore)),
      reasons: reasons.length > 0 ? reasons : ["general repository context"],
    };
  }
}
