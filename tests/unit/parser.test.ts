import { describe, expect, it } from "vitest";
import { TypeScriptJavaScriptParser } from "../../src/indexer/parser.js";

describe("TypeScriptJavaScriptParser", () => {
  const parser = new TypeScriptJavaScriptParser();

  it("extracts classes, interfaces, and methods correctly", () => {
    const code = `
      import { Token } from './token.js';
      import * as Config from './config.js';

      export interface UserSession {
        id: string;
        expiresAt: number;
      }

      export class AuthProvider {
        private secret: string;

        constructor(secret: string) {
          this.secret = secret;
        }

        public verifyToken(token: string): boolean {
          return true;
        }
      }

      export const DEFAULT_EXPIRY = 3600;
    `;

    const parsed = parser.parse(code, "src/auth/auth-provider.ts");

    expect(parsed.language).toBe("typescript");
    expect(parsed.symbols.some((s) => s.name === "UserSession" && s.kind === "interface")).toBe(true);
    expect(parsed.symbols.some((s) => s.name === "AuthProvider" && s.kind === "class" && s.isExported)).toBe(true);
    expect(parsed.symbols.some((s) => s.name === "DEFAULT_EXPIRY" && s.kind === "variable")).toBe(true);

    expect(parsed.imports.some((i) => i.importedSymbol === "Token" && i.sourceModule === "./token.js")).toBe(true);
    expect(parsed.exports.some((e) => e.symbolName === "AuthProvider")).toBe(true);
  });

  it("handles arrow functions and type aliases", () => {
    const code = `
      export type QueryResult<T> = { data: T; error?: Error };

      export const calculateHash = async (input: string): Promise<string> => {
        return input;
      };
    `;

    const parsed = parser.parse(code, "src/utils/crypto.ts");
    expect(parsed.symbols.some((s) => s.name === "QueryResult" && s.kind === "type")).toBe(true);
    expect(parsed.symbols.some((s) => s.name === "calculateHash" && s.kind === "function")).toBe(true);
  });
});
