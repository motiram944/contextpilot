export interface ExtractedSymbol {
  name: string;
  kind: "function" | "class" | "interface" | "type" | "variable" | "enum" | "method";
  lineStart: number;
  lineEnd: number;
  isExported: boolean;
  signature: string;
  docstring?: string;
}

export interface ExtractedImport {
  importedSymbol: string;
  sourceModule: string;
}

export interface ExtractedExport {
  symbolName: string;
  isDefault: boolean;
  lineNumber: number;
}

export interface ParsedSource {
  language: string;
  symbols: ExtractedSymbol[];
  imports: ExtractedImport[];
  exports: ExtractedExport[];
  astSummary: string;
}

export interface LanguageParser {
  readonly languageName: string;
  supports(extension: string): boolean;
  parse(source: string, filePath: string): ParsedSource;
}

/**
 * Robust TypeScript & JavaScript AST & symbol parser.
 * Designed with extensible interface for future Python, Java, Go, and Rust support.
 */
export class TypeScriptJavaScriptParser implements LanguageParser {
  public readonly languageName = "typescript";

  public supports(extension: string): boolean {
    const ext = extension.toLowerCase();
    return [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts"].includes(ext);
  }

  public parse(source: string, filePath: string): ParsedSource {
    const symbols: ExtractedSymbol[] = [];
    const imports: ExtractedImport[] = [];
    const exports: ExtractedExport[] = [];

    const lines = source.split(/\r?\n/);
    const totalLines = lines.length;

    let currentDocstring = "";

    for (let i = 0; i < totalLines; i++) {
      const line = lines[i].trim();
      const lineNum = i + 1;

      // Track comments/docstrings
      if (line.startsWith("/**") || line.startsWith("/*") || line.startsWith("*") || line.startsWith("//")) {
        if (line.startsWith("/**") || line.startsWith("/*")) {
          currentDocstring = line;
        } else if (currentDocstring && (line.startsWith("*") || line.endsWith("*/"))) {
          currentDocstring += `\n${line}`;
        }
        continue;
      }

      // --- 1. Import Extraction ---
      // Formats: import { A, B as C } from './module'; import D from './module'; import * as E from './module';
      const importMatch = line.match(/^import\s+(?:type\s+)?(?:([a-zA-Z0-9_$]+)|(?:\{([^}]+)\})|(?:\*\s+as\s+([a-zA-Z0-9_$]+)))\s+from\s+['"]([^'"]+)['"]/);
      if (importMatch) {
        const defaultImport = importMatch[1];
        const namedImports = importMatch[2];
        const starImport = importMatch[3];
        const modulePath = importMatch[4];

        if (defaultImport) {
          imports.push({ importedSymbol: defaultImport, sourceModule: modulePath });
        }
        if (starImport) {
          imports.push({ importedSymbol: starImport, sourceModule: modulePath });
        }
        if (namedImports) {
          const names = namedImports.split(",").map((n) => n.trim().split(/\s+as\s+/)[0].trim()).filter(Boolean);
          for (const name of names) {
            imports.push({ importedSymbol: name, sourceModule: modulePath });
          }
        }
        currentDocstring = "";
        continue;
      }

      // Require syntax: const { A } = require('./module') or const B = require('./module')
      const requireMatch = line.match(/(?:const|let|var)\s+(?:([a-zA-Z0-9_$]+)|\{([^}]+)\})\s*=\s*require\(['"]([^'"]+)['"]\)/);
      if (requireMatch) {
        const defaultReq = requireMatch[1];
        const namedReq = requireMatch[2];
        const modulePath = requireMatch[3];
        if (defaultReq) {
          imports.push({ importedSymbol: defaultReq, sourceModule: modulePath });
        }
        if (namedReq) {
          const names = namedReq.split(",").map((n) => n.trim().split(":")[0].trim()).filter(Boolean);
          for (const name of names) {
            imports.push({ importedSymbol: name, sourceModule: modulePath });
          }
        }
        currentDocstring = "";
        continue;
      }

      // Re-export syntax: export { A, B } from './module'
      const reExportMatch = line.match(/^export\s+(?:\{([^}]+)\}|\*)\s+from\s+['"]([^'"]+)['"]/);
      if (reExportMatch) {
        const reExported = reExportMatch[1];
        const modulePath = reExportMatch[2];
        if (reExported) {
          const names = reExported.split(",").map((n) => n.trim().split(/\s+as\s+/)[0].trim()).filter(Boolean);
          for (const name of names) {
            imports.push({ importedSymbol: name, sourceModule: modulePath });
            exports.push({ symbolName: name, isDefault: false, lineNumber: lineNum });
          }
        }
        currentDocstring = "";
        continue;
      }

      // --- 2. Export Declarations ---
      const isExported = line.startsWith("export ");
      const isDefaultExport = line.startsWith("export default ");

      // --- 3. Symbol Declarations ---

      // Classes
      const classMatch = line.match(/(?:export\s+(?:default\s+)?)?class\s+([a-zA-Z0-9_$]+)(?:\s+extends\s+([a-zA-Z0-9_$.]+))?(?:\s+implements\s+([^{]+))?/);
      if (classMatch) {
        const className = classMatch[1];
        const endLine = this.findMatchingClosingBrace(lines, i);
        const signature = line.replace(/\{.*$/, "").trim();
        symbols.push({
          name: className,
          kind: "class",
          lineStart: lineNum,
          lineEnd: endLine,
          isExported,
          signature,
          docstring: currentDocstring || undefined,
        });
        if (isExported) {
          exports.push({ symbolName: className, isDefault: isDefaultExport, lineNumber: lineNum });
        }
        currentDocstring = "";
        continue;
      }

      // Interfaces
      const ifaceMatch = line.match(/(?:export\s+)?interface\s+([a-zA-Z0-9_$]+)(?:<[^>]+>)?(?:\s+extends\s+([^{]+))?/);
      if (ifaceMatch) {
        const ifaceName = ifaceMatch[1];
        const endLine = this.findMatchingClosingBrace(lines, i);
        const signature = line.replace(/\{.*$/, "").trim();
        symbols.push({
          name: ifaceName,
          kind: "interface",
          lineStart: lineNum,
          lineEnd: endLine,
          isExported,
          signature,
          docstring: currentDocstring || undefined,
        });
        if (isExported) {
          exports.push({ symbolName: ifaceName, isDefault: false, lineNumber: lineNum });
        }
        currentDocstring = "";
        continue;
      }

      // Type aliases
      const typeMatch = line.match(/(?:export\s+)?type\s+([a-zA-Z0-9_$]+)(?:<[^>]+>)?\s*=\s*(.+)/);
      if (typeMatch) {
        const typeName = typeMatch[1];
        const signature = line.length > 120 ? `${line.substring(0, 117)}...` : line;
        symbols.push({
          name: typeName,
          kind: "type",
          lineStart: lineNum,
          lineEnd: lineNum,
          isExported,
          signature,
          docstring: currentDocstring || undefined,
        });
        if (isExported) {
          exports.push({ symbolName: typeName, isDefault: false, lineNumber: lineNum });
        }
        currentDocstring = "";
        continue;
      }

      // Enums
      const enumMatch = line.match(/(?:export\s+)?enum\s+([a-zA-Z0-9_$]+)/);
      if (enumMatch) {
        const enumName = enumMatch[1];
        const endLine = this.findMatchingClosingBrace(lines, i);
        symbols.push({
          name: enumName,
          kind: "enum",
          lineStart: lineNum,
          lineEnd: endLine,
          isExported,
          signature: line.replace(/\{.*$/, "").trim(),
          docstring: currentDocstring || undefined,
        });
        if (isExported) {
          exports.push({ symbolName: enumName, isDefault: false, lineNumber: lineNum });
        }
        currentDocstring = "";
        continue;
      }

      // Functions (standard, async, generator)
      const funcMatch = line.match(/(?:export\s+(?:default\s+)?)?(?:async\s+)?function\s*\*?\s*([a-zA-Z0-9_$]+)\s*(?:<[^>]+>)?\s*\(([^)]*)\)/);
      if (funcMatch) {
        const funcName = funcMatch[1];
        const endLine = this.findMatchingClosingBrace(lines, i);
        const signature = line.replace(/\{.*$/, "").trim();
        symbols.push({
          name: funcName,
          kind: "function",
          lineStart: lineNum,
          lineEnd: endLine,
          isExported,
          signature,
          docstring: currentDocstring || undefined,
        });
        if (isExported) {
          exports.push({ symbolName: funcName, isDefault: isDefaultExport, lineNumber: lineNum });
        }
        currentDocstring = "";
        continue;
      }

      // Arrow functions & const functions: const foo = async (...) => ... or const foo = async (...): Promise<T> => ...
      const arrowMatch = line.match(/(?:export\s+)?(?:const|let|var)\s+([a-zA-Z0-9_$]+)\s*(?::\s*[^=]+)?\s*=\s*(?:async\s+)?(?:\([^)]*\)|[a-zA-Z0-9_$]+)(?:\s*:\s*[^=]+)?\s*=>/);
      if (arrowMatch) {
        const funcName = arrowMatch[1];
        const endLine = this.findMatchingClosingBrace(lines, i);
        const signature = line.replace(/\{.*$/, "").trim();
        symbols.push({
          name: funcName,
          kind: "function",
          lineStart: lineNum,
          lineEnd: endLine,
          isExported,
          signature,
          docstring: currentDocstring || undefined,
        });
        if (isExported) {
          exports.push({ symbolName: funcName, isDefault: false, lineNumber: lineNum });
        }
        currentDocstring = "";
        continue;
      }

      // Exported constants/variables
      const varMatch = line.match(/^export\s+(?:const|let|var)\s+([a-zA-Z0-9_$]+)/);
      if (varMatch) {
        const varName = varMatch[1];
        symbols.push({
          name: varName,
          kind: "variable",
          lineStart: lineNum,
          lineEnd: lineNum,
          isExported: true,
          signature: line.replace(/;.*$/, "").trim(),
          docstring: currentDocstring || undefined,
        });
        exports.push({ symbolName: varName, isDefault: false, lineNumber: lineNum });
        currentDocstring = "";
        continue;
      }

      // Clear docstring if normal statement reached
      if (line.length > 0 && !line.startsWith("//") && !line.startsWith("/*")) {
        currentDocstring = "";
      }
    }

    const astSummary = this.buildSummary(symbols, imports, exports);

    return {
      language: filePath.endsWith(".ts") || filePath.endsWith(".tsx") ? "typescript" : "javascript",
      symbols,
      imports,
      exports,
      astSummary,
    };
  }

  private findMatchingClosingBrace(lines: string[], startIdx: number): number {
    let braceCount = 0;
    let foundOpen = false;

    for (let i = startIdx; i < Math.min(lines.length, startIdx + 500); i++) {
      const line = lines[i];
      for (const ch of line) {
        if (ch === "{") {
          braceCount++;
          foundOpen = true;
        } else if (ch === "}") {
          braceCount--;
          if (foundOpen && braceCount <= 0) {
            return i + 1;
          }
        }
      }
    }
    return Math.min(lines.length, startIdx + 20);
  }

  private buildSummary(symbols: ExtractedSymbol[], imports: ExtractedImport[], exports: ExtractedExport[]): string {
    const symbolSummaries = symbols
      .slice(0, 15)
      .map((s) => `${s.kind} ${s.name}${s.isExported ? " [exported]" : ""}`)
      .join(", ");

    const importModules = Array.from(new Set(imports.map((i) => i.sourceModule)))
      .slice(0, 8)
      .join(", ");

    const exportNames = exports.slice(0, 5).map((e) => e.symbolName).join(", ");

    return `Symbols: ${symbolSummaries || "none"} | Imports: ${importModules || "none"} | Exports: ${exportNames || "none"}`;
  }
}

/**
 * Universal AST Parser Registry.
 * Extensible for Python, Java, Go, Rust in future versions.
 */
export class ParserRegistry {
  private parsers: LanguageParser[] = [];

  constructor() {
    this.register(new TypeScriptJavaScriptParser());
  }

  public register(parser: LanguageParser): void {
    this.parsers.unshift(parser);
  }

  public parse(source: string, filePath: string): ParsedSource {
    const ext = `.${filePath.split(".").pop() || ""}`.toLowerCase();
    for (const parser of this.parsers) {
      if (parser.supports(ext)) {
        return parser.parse(source, filePath);
      }
    }

    // Default fallback parser for other text files (JSON, Markdown, YAML, SQL)
    return {
      language: "text",
      symbols: [],
      imports: [],
      exports: [],
      astSummary: "Text file",
    };
  }
}
