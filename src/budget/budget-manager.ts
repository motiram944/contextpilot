import { readFileSync } from "node:fs";
import type { ContextPilotConfig } from "../config/config.js";
import { SymbolExtractor, type StructuralSummary } from "../indexer/symbol-extractor.js";
import type { RankedResult } from "../retrieval/ranker.js";

export interface BudgetedFileContext {
  rankedResult: RankedResult;
  relativePath: string;
  isSummarized: boolean;
  contentOrSummary: string;
  estimatedTokens: number;
}

export interface BudgetAllocation {
  selectedFiles: BudgetedFileContext[];
  totalTokens: number;
  totalFiles: number;
  exhaustedBudget: boolean;
}

export class BudgetManager {
  private config: ContextPilotConfig;

  constructor(config: ContextPilotConfig) {
    this.config = config;
  }

  public static estimateTokens(text: string): number {
    return Math.ceil(text.length / 3.8);
  }

  public allocate(ranked: RankedResult[]): BudgetAllocation {
    const selected: BudgetedFileContext[] = [];
    let currentTokens = 300; // Reserve for classification, architecture headers, XML envelope
    const maxTokens = this.config.maxContextTokens;
    const maxFiles = this.config.maxFiles;

    for (const item of ranked) {
      if (selected.length >= maxFiles) break;

      const fileRec = item.candidate.file;
      let rawContent = "";
      try {
        rawContent = readFileSync(fileRec.path, "utf-8");
      } catch {
        continue;
      }

      const lines = rawContent.split(/\r?\n/);
      const isLarge = lines.length > 120 || rawContent.length > 5000;

      let contentOrSummary: string;
      let isSummarized: boolean;

      if (isLarge) {
        // Structural summarization for large files
        const extractedSymbols = item.candidate.symbols.map((s) => ({
          name: s.name,
          kind: s.kind as any,
          lineStart: s.line_start,
          lineEnd: s.line_end,
          isExported: s.is_exported === 1,
          signature: s.signature || `${s.kind} ${s.name}`,
          docstring: s.docstring || undefined,
        }));
        const summary: StructuralSummary = SymbolExtractor.generateStructuralSummary(
          fileRec.relative_path,
          extractedSymbols
        );
        const topSymbols = item.candidate.symbols
          .slice(0, 10)
          .map((s) => `  - ${s.kind} ${s.name} (${s.is_exported ? "exported" : "internal"}, lines ${s.line_start}-${s.line_end})`)
          .join("\n");

        contentOrSummary = `[Structural Summary - File size: ${lines.length} lines, ${Math.round(fileRec.size_bytes / 1024)}KB]\n${summary.interfaceOutline}\nTop Symbol Signatures:\n${topSymbols}`;
        isSummarized = true;
      } else {
        // Compact verbatim excerpt for small to medium files
        contentOrSummary = rawContent;
        isSummarized = false;
      }

      const itemTokens = BudgetManager.estimateTokens(contentOrSummary);

      if (currentTokens + itemTokens <= maxTokens) {
        selected.push({
          rankedResult: item,
          relativePath: fileRec.relative_path,
          isSummarized,
          contentOrSummary,
          estimatedTokens: itemTokens,
        });
        currentTokens += itemTokens;
      } else if (isSummarized && currentTokens + 200 <= maxTokens) {
        // Include minimal outline if budget is tight
        const miniSummary = `[Outline: ${fileRec.relative_path} | ${item.candidate.symbols.length} symbols | score: ${item.explanation.score}]`;
        selected.push({
          rankedResult: item,
          relativePath: fileRec.relative_path,
          isSummarized: true,
          contentOrSummary: miniSummary,
          estimatedTokens: 60,
        });
        currentTokens += 60;
        break;
      }
    }

    return {
      selectedFiles: selected,
      totalTokens: currentTokens,
      totalFiles: selected.length,
      exhaustedBudget: currentTokens >= maxTokens * 0.95,
    };
  }
}
