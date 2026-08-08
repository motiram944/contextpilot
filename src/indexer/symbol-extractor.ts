import type { ExtractedSymbol } from "./parser.js";

export interface StructuralSummary {
  filePath: string;
  isTest: boolean;
  exportedSymbols: string[];
  interfaceOutline: string;
  totalSymbols: number;
}

export class SymbolExtractor {
  public static isTestFile(filePath: string): boolean {
    const normalized = filePath.replace(/\\/g, "/").toLowerCase();
    return (
      normalized.includes(".test.") ||
      normalized.includes(".spec.") ||
      normalized.includes("/__tests__/") ||
      normalized.startsWith("tests/") ||
      normalized.startsWith("test/") ||
      normalized.includes("/fixtures/")
    );
  }

  public static generateStructuralSummary(filePath: string, symbols: ExtractedSymbol[]): StructuralSummary {
    const isTest = this.isTestFile(filePath);
    const exportedSymbols = symbols.filter((s) => s.isExported).map((s) => s.name);

    const outlineLines: string[] = [];
    for (const sym of symbols) {
      if (sym.isExported || symbols.length <= 10) {
        const prefix = sym.isExported ? "export " : "";
        const sig = sym.signature || `${sym.kind} ${sym.name}`;
        outlineLines.push(`  ${prefix}${sig} (lines ${sym.lineStart}-${sym.lineEnd})`);
      }
    }

    const interfaceOutline = outlineLines.length > 0
      ? `Structural Outline:\n${outlineLines.join("\n")}`
      : "No exported structural symbols.";

    return {
      filePath,
      isTest,
      exportedSymbols,
      interfaceOutline,
      totalSymbols: symbols.length,
    };
  }

  public static formatSymbolForPacket(sym: ExtractedSymbol, relPath: string): string {
    const exp = sym.isExported ? "exported " : "";
    const sig = sym.signature ? ` — \`${sym.signature}\`` : "";
    return `- ${sym.name} (${exp}${sym.kind}) in \`${relPath}:${sym.lineStart}\`${sig}`;
  }
}
