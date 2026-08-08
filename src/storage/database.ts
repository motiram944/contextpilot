import Database, { type Database as SQLiteDatabase } from "better-sqlite3";
import { existsSync, mkdirSync, readFileSync, renameSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export interface FileRecord {
  id?: number;
  path: string;
  relative_path: string;
  language: string;
  size_bytes: number;
  hash: string;
  mtime_ms: number;
  package_name?: string | null;
  is_test: number;
  ast_summary?: string | null;
  indexed_at: number;
}

export interface SymbolRecord {
  id?: number;
  file_id: number;
  name: string;
  kind: string;
  line_start: number;
  line_end: number;
  is_exported: number;
  signature?: string | null;
  docstring?: string | null;
}

export interface ImportRecord {
  id?: number;
  file_id: number;
  imported_symbol: string;
  source_module: string;
  resolved_file_id?: number | null;
}

export interface ExportRecord {
  id?: number;
  file_id: number;
  symbol_name: string;
  is_default: number;
  line_number?: number | null;
}

export interface DependencyEdgeRecord {
  id?: number;
  source_file_id: number;
  target_file_id: number;
  edge_type: string;
  weight?: number;
}

export interface GitActivityRecord {
  id?: number;
  file_id: number;
  commit_hash?: string | null;
  author?: string | null;
  commit_time_ms?: number | null;
  change_type?: string | null;
}

export interface IndexStats {
  totalFiles: number;
  totalSymbols: number;
  totalImports: number;
  totalEdges: number;
  lastIndexed: string | null;
  databasePath: string;
}

export class DatabaseManager {
  private db: SQLiteDatabase | null = null;
  public readonly dbPath: string;

  constructor(databaseDir: string) {
    if (!existsSync(databaseDir)) {
      mkdirSync(databaseDir, { recursive: true });
    }
    this.dbPath = join(databaseDir, "index.db");
    this.initDatabase();
  }

  private initDatabase(): void {
    try {
      this.db = new Database(this.dbPath);
      this.db.pragma("journal_mode = WAL");
      this.db.pragma("synchronous = NORMAL");
      this.db.pragma("foreign_keys = ON");
      this.applySchema();
    } catch {
      this.recoverCorruptedDatabase();
    }
  }

  private recoverCorruptedDatabase(): void {
    try {
      if (this.db) {
        try {
          this.db.close();
        } catch {}
      }
      if (existsSync(this.dbPath)) {
        const backupPath = `${this.dbPath}.corrupted.${Date.now()}`;
        renameSync(this.dbPath, backupPath);
      }
      this.db = new Database(this.dbPath);
      this.db.pragma("journal_mode = WAL");
      this.db.pragma("synchronous = NORMAL");
      this.applySchema();
    } catch {
      this.db = null;
    }
  }

  private applySchema(): void {
    if (!this.db) return;
    const candidates = [
      join(__dirname, "schema.sql"),
      join(__dirname, "..", "src", "storage", "schema.sql"),
      join(__dirname, "..", "..", "src", "storage", "schema.sql"),
      join(process.cwd(), "src", "storage", "schema.sql"),
    ];

    let sql = "";
    for (const p of candidates) {
      if (existsSync(p)) {
        try {
          sql = readFileSync(p, "utf-8");
          break;
        } catch {}
      }
    }

    if (!sql) {
      sql = `
        CREATE TABLE IF NOT EXISTS files (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          path TEXT UNIQUE NOT NULL,
          relative_path TEXT NOT NULL,
          language TEXT NOT NULL,
          size_bytes INTEGER NOT NULL,
          hash TEXT NOT NULL,
          mtime_ms INTEGER NOT NULL,
          package_name TEXT,
          is_test INTEGER NOT NULL DEFAULT 0,
          ast_summary TEXT,
          indexed_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS symbols (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
          name TEXT NOT NULL,
          kind TEXT NOT NULL,
          line_start INTEGER NOT NULL,
          line_end INTEGER NOT NULL,
          is_exported INTEGER NOT NULL DEFAULT 0,
          signature TEXT,
          docstring TEXT
        );
        CREATE TABLE IF NOT EXISTS imports (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
          imported_symbol TEXT NOT NULL,
          source_module TEXT NOT NULL,
          resolved_file_id INTEGER REFERENCES files(id) ON DELETE SET NULL
        );
        CREATE TABLE IF NOT EXISTS exports (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
          symbol_name TEXT NOT NULL,
          is_default INTEGER NOT NULL DEFAULT 0,
          line_number INTEGER
        );
        CREATE TABLE IF NOT EXISTS symbol_references (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
          symbol_name TEXT NOT NULL,
          line_number INTEGER
        );
        CREATE TABLE IF NOT EXISTS dependency_edges (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          source_file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
          target_file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
          edge_type TEXT NOT NULL,
          weight REAL NOT NULL DEFAULT 1.0,
          UNIQUE(source_file_id, target_file_id, edge_type)
        );
        CREATE TABLE IF NOT EXISTS git_activity (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
          commit_hash TEXT,
          author TEXT,
          commit_time_ms INTEGER,
          change_type TEXT
        );
        CREATE TABLE IF NOT EXISTS metadata (
          key TEXT PRIMARY KEY,
          value TEXT
        );
        CREATE TABLE IF NOT EXISTS feedback_events (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          prompt TEXT NOT NULL,
          predicted_files TEXT NOT NULL,
          actual_files TEXT,
          created_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_files_relpath ON files(relative_path);
        CREATE INDEX IF NOT EXISTS idx_files_package ON files(package_name);
        CREATE INDEX IF NOT EXISTS idx_symbols_name ON symbols(name);
        CREATE INDEX IF NOT EXISTS idx_symbols_file ON symbols(file_id);
        CREATE INDEX IF NOT EXISTS idx_imports_file ON imports(file_id);
        CREATE INDEX IF NOT EXISTS idx_dep_source ON dependency_edges(source_file_id);
        CREATE INDEX IF NOT EXISTS idx_dep_target ON dependency_edges(target_file_id);
      `;
    }
    this.db.exec(sql);
  }

  public getRawDb(): SQLiteDatabase | null {
    return this.db;
  }

  public isAvailable(): boolean {
    return this.db !== null;
  }

  public upsertFile(file: FileRecord): number {
    if (!this.db) return 0;
    const stmt = this.db.prepare(`
      INSERT INTO files (path, relative_path, language, size_bytes, hash, mtime_ms, package_name, is_test, ast_summary, indexed_at)
      VALUES (@path, @relative_path, @language, @size_bytes, @hash, @mtime_ms, @package_name, @is_test, @ast_summary, @indexed_at)
      ON CONFLICT(path) DO UPDATE SET
        relative_path = excluded.relative_path,
        language = excluded.language,
        size_bytes = excluded.size_bytes,
        hash = excluded.hash,
        mtime_ms = excluded.mtime_ms,
        package_name = excluded.package_name,
        is_test = excluded.is_test,
        ast_summary = excluded.ast_summary,
        indexed_at = excluded.indexed_at
      RETURNING id;
    `);
    const record = {
      ...file,
      package_name: file.package_name ?? null,
      ast_summary: file.ast_summary ?? null,
    };
    const result = stmt.get(record) as { id: number };
    return result.id;
  }

  public getFileByPath(filePath: string): FileRecord | undefined {
    if (!this.db) return undefined;
    const stmt = this.db.prepare("SELECT * FROM files WHERE path = ? OR relative_path = ?");
    return stmt.get(filePath, filePath) as FileRecord | undefined;
  }

  public getAllFiles(): FileRecord[] {
    if (!this.db) return [];
    return this.db.prepare("SELECT * FROM files").all() as FileRecord[];
  }

  public deleteFile(filePath: string): void {
    if (!this.db) return;
    this.db.prepare("DELETE FROM files WHERE path = ?").run(filePath);
  }

  public clearFileData(fileId: number): void {
    if (!this.db) return;
    this.db.prepare("DELETE FROM symbols WHERE file_id = ?").run(fileId);
    this.db.prepare("DELETE FROM imports WHERE file_id = ?").run(fileId);
    this.db.prepare("DELETE FROM exports WHERE file_id = ?").run(fileId);
    this.db.prepare("DELETE FROM symbol_references WHERE file_id = ?").run(fileId);
    this.db.prepare("DELETE FROM dependency_edges WHERE source_file_id = ? OR target_file_id = ?").run(fileId, fileId);
  }

  public insertSymbols(symbols: SymbolRecord[]): void {
    if (!this.db || symbols.length === 0) return;
    const stmt = this.db.prepare(`
      INSERT INTO symbols (file_id, name, kind, line_start, line_end, is_exported, signature, docstring)
      VALUES (@file_id, @name, @kind, @line_start, @line_end, @is_exported, @signature, @docstring)
    `);
    const insertMany = this.db.transaction((items: SymbolRecord[]) => {
      for (const item of items) {
        stmt.run({
          ...item,
          signature: item.signature ?? null,
          docstring: item.docstring ?? null,
        });
      }
    });
    insertMany(symbols);
  }

  public insertImports(imports: ImportRecord[]): void {
    if (!this.db || imports.length === 0) return;
    const stmt = this.db.prepare(`
      INSERT INTO imports (file_id, imported_symbol, source_module, resolved_file_id)
      VALUES (@file_id, @imported_symbol, @source_module, @resolved_file_id)
    `);
    const insertMany = this.db.transaction((items: ImportRecord[]) => {
      for (const item of items) {
        stmt.run({
          ...item,
          resolved_file_id: item.resolved_file_id ?? null,
        });
      }
    });
    insertMany(imports);
  }

  public insertExports(exports: ExportRecord[]): void {
    if (!this.db || exports.length === 0) return;
    const stmt = this.db.prepare(`
      INSERT INTO exports (file_id, symbol_name, is_default, line_number)
      VALUES (@file_id, @symbol_name, @is_default, @line_number)
    `);
    const insertMany = this.db.transaction((items: ExportRecord[]) => {
      for (const item of items) {
        stmt.run({
          ...item,
          line_number: item.line_number ?? null,
        });
      }
    });
    insertMany(exports);
  }

  public insertDependencyEdges(edges: DependencyEdgeRecord[]): void {
    if (!this.db || edges.length === 0) return;
    const stmt = this.db.prepare(`
      INSERT OR IGNORE INTO dependency_edges (source_file_id, target_file_id, edge_type, weight)
      VALUES (@source_file_id, @target_file_id, @edge_type, @weight)
    `);
    const insertMany = this.db.transaction((items: DependencyEdgeRecord[]) => {
      for (const item of items) {
        stmt.run({
          ...item,
          weight: item.weight ?? 1.0,
        });
      }
    });
    insertMany(edges);
  }

  public insertGitActivity(records: GitActivityRecord[]): void {
    if (!this.db || records.length === 0) return;
    const stmt = this.db.prepare(`
      INSERT INTO git_activity (file_id, commit_hash, author, commit_time_ms, change_type)
      VALUES (@file_id, @commit_hash, @author, @commit_time_ms, @change_type)
    `);
    const insertMany = this.db.transaction((items: GitActivityRecord[]) => {
      for (const item of items) {
        stmt.run({
          ...item,
          commit_hash: item.commit_hash ?? null,
          author: item.author ?? null,
          commit_time_ms: item.commit_time_ms ?? null,
          change_type: item.change_type ?? null,
        });
      }
    });
    insertMany(records);
  }

  public setMetadata(key: string, value: string): void {
    if (!this.db) return;
    this.db.prepare(`
      INSERT INTO metadata (key, value)
      VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `).run(key, value);
  }

  public getMetadata(key: string): string | undefined {
    if (!this.db) return undefined;
    const row = this.db.prepare("SELECT value FROM metadata WHERE key = ?").get(key) as { value: string } | undefined;
    return row ? row.value : undefined;
  }

  public findSymbolsByNames(names: string[]): Array<SymbolRecord & { path: string; relative_path: string }> {
    if (!this.db || names.length === 0) return [];
    const placeholders = names.map(() => "?").join(",");
    const stmt = this.db.prepare(`
      SELECT s.*, f.path, f.relative_path
      FROM symbols s
      JOIN files f ON s.file_id = f.id
      WHERE s.name IN (${placeholders}) OR LOWER(s.name) IN (${placeholders})
    `);
    const lowerNames = names.map((n) => n.toLowerCase());
    return stmt.all(...names, ...lowerNames) as Array<SymbolRecord & { path: string; relative_path: string }>;
  }

  public findFilesBySymbolSubstrings(substrings: string[]): FileRecord[] {
    if (!this.db || substrings.length === 0) return [];
    const conditions = substrings.map(() => "s.name LIKE ?").join(" OR ");
    const params = substrings.map((s) => `%${s}%`);
    const stmt = this.db.prepare(`
      SELECT DISTINCT f.*
      FROM files f
      JOIN symbols s ON f.id = s.file_id
      WHERE ${conditions}
      LIMIT 25
    `);
    return stmt.all(...params) as FileRecord[];
  }

  public findFilesByPathPatterns(patterns: string[]): FileRecord[] {
    if (!this.db || patterns.length === 0) return [];
    const results: FileRecord[] = [];
    for (const pattern of patterns) {
      const clean = pattern.replace(/\\/g, "/");
      const stmt = this.db.prepare(`
        SELECT * FROM files 
        WHERE relative_path LIKE @pattern OR relative_path LIKE @prefixPattern
        LIMIT 10;
      `);
      const matched = stmt.all({
        pattern: `%${clean}%`,
        prefixPattern: `%/${clean}%`,
      }) as FileRecord[];
      results.push(...matched);
    }
    return results;
  }

  public findFilesByKeywordsOrDomains(keywords: string[], domains: string[]): FileRecord[] {
    if (!this.db || (keywords.length === 0 && domains.length === 0)) return [];
    const conditions: string[] = [];
    const params: Record<string, string> = {};

    let i = 0;
    for (const kw of keywords) {
      if (kw.length > 2) {
        conditions.push(`relative_path LIKE @kw${i} OR ast_summary LIKE @kw${i}`);
        params[`kw${i}`] = `%${kw}%`;
        i++;
      }
    }
    for (const dom of domains) {
      if (dom.length > 2) {
        conditions.push(`relative_path LIKE @dom${i} OR ast_summary LIKE @dom${i}`);
        params[`dom${i}`] = `%${dom}%`;
        i++;
      }
    }

    if (conditions.length === 0) return [];
    const sql = `SELECT * FROM files WHERE ${conditions.join(" OR ")} LIMIT 20;`;
    return this.db.prepare(sql).all(params) as FileRecord[];
  }

  public getDirectDependencies(fileId: number): Array<{ file: FileRecord; edge_type: string; weight: number }> {
    if (!this.db) return [];
    const stmt = this.db.prepare(`
      SELECT f.*, e.edge_type, e.weight
      FROM dependency_edges e
      JOIN files f ON e.target_file_id = f.id
      WHERE e.source_file_id = ?
    `);
    const rows = stmt.all(fileId) as Array<FileRecord & { edge_type: string; weight: number }>;
    return rows.map((r) => ({
      file: r,
      edge_type: r.edge_type,
      weight: r.weight,
    }));
  }

  public getDirectDependents(fileId: number): Array<{ file: FileRecord; edge_type: string; weight: number }> {
    if (!this.db) return [];
    const stmt = this.db.prepare(`
      SELECT f.*, e.edge_type, e.weight
      FROM dependency_edges e
      JOIN files f ON e.source_file_id = f.id
      WHERE e.target_file_id = ?
    `);
    const rows = stmt.all(fileId) as Array<FileRecord & { edge_type: string; weight: number }>;
    return rows.map((r) => ({
      file: r,
      edge_type: r.edge_type,
      weight: r.weight,
    }));
  }

  public getAllDependencyEdges(): Array<{ source_path: string; target_path: string; edge_type: string; weight: number }> {
    if (!this.db) return [];
    const stmt = this.db.prepare(`
      SELECT f1.relative_path as source_path, f2.relative_path as target_path, e.edge_type, e.weight
      FROM dependency_edges e
      JOIN files f1 ON e.source_file_id = f1.id
      JOIN files f2 ON e.target_file_id = f2.id
    `);
    return stmt.all() as Array<{ source_path: string; target_path: string; edge_type: string; weight: number }>;
  }

  public getSymbolsForFile(fileId: number): SymbolRecord[] {
    if (!this.db) return [];
    return this.db.prepare("SELECT * FROM symbols WHERE file_id = ? ORDER BY line_start ASC").all(fileId) as SymbolRecord[];
  }

  public getRecentGitFiles(limit: number = 10): Array<FileRecord & { commit_time_ms: number }> {
    if (!this.db) return [];
    const stmt = this.db.prepare(`
      SELECT f.*, g.commit_time_ms
      FROM files f
      JOIN git_activity g ON f.id = g.file_id
      ORDER BY g.commit_time_ms DESC
      LIMIT ?
    `);
    return stmt.all(limit) as Array<FileRecord & { commit_time_ms: number }>;
  }

  public getTestFilesForSource(fileRelPath: string): FileRecord[] {
    if (!this.db) return [];
    const baseName = fileRelPath.split("/").pop()?.replace(/\.[^/.]+$/, "") || "";
    const stmt = this.db.prepare(`
      SELECT * FROM files
      WHERE is_test = 1 AND (relative_path LIKE ? OR relative_path LIKE ?)
      LIMIT 5
    `);
    return stmt.all(`%${baseName}.test.%`, `%${baseName}.spec.%`) as FileRecord[];
  }

  public getStats(): IndexStats {
    if (!this.db) {
      return {
        totalFiles: 0,
        totalSymbols: 0,
        totalImports: 0,
        totalEdges: 0,
        lastIndexed: null,
        databasePath: this.dbPath,
      };
    }
    const fileCount = (this.db.prepare("SELECT COUNT(*) as c FROM files").get() as { c: number }).c;
    const symbolCount = (this.db.prepare("SELECT COUNT(*) as c FROM symbols").get() as { c: number }).c;
    const importCount = (this.db.prepare("SELECT COUNT(*) as c FROM imports").get() as { c: number }).c;
    const edgeCount = (this.db.prepare("SELECT COUNT(*) as c FROM dependency_edges").get() as { c: number }).c;
    const lastIndexed = this.getMetadata("last_indexed_at") || null;

    return {
      totalFiles: fileCount,
      totalSymbols: symbolCount,
      totalImports: importCount,
      totalEdges: edgeCount,
      lastIndexed,
      databasePath: this.dbPath,
    };
  }

  public reset(): void {
    if (!this.db) return;
    this.db.exec(`
      DELETE FROM feedback_events;
      DELETE FROM git_activity;
      DELETE FROM dependency_edges;
      DELETE FROM symbol_references;
      DELETE FROM exports;
      DELETE FROM imports;
      DELETE FROM symbols;
      DELETE FROM files;
      DELETE FROM metadata;
      VACUUM;
    `);
  }

  public close(): void {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
  }
}
