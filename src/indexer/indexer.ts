import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ContextPilotConfig } from "../config/config.js";
import { DatabaseManager, type FileRecord } from "../storage/database.js";
import { DependencyBuilder } from "./dependency-builder.js";
import { FileScanner, type ScannedFile } from "./file-scanner.js";
import { ParserRegistry } from "./parser.js";

export interface IndexResult {
  indexedFiles: number;
  updatedFiles: number;
  removedFiles: number;
  durationMs: number;
  totalFiles: number;
}

export class Indexer {
  private projectRoot: string;
  private config: ContextPilotConfig;
  private db: DatabaseManager;
  private parserRegistry: ParserRegistry;

  constructor(projectRoot: string, config: ContextPilotConfig, db?: DatabaseManager) {
    this.projectRoot = projectRoot;
    this.config = config;
    this.db = db || new DatabaseManager(config.databaseDir);
    this.parserRegistry = new ParserRegistry();
  }

  public getDatabase(): DatabaseManager {
    return this.db;
  }

  public runIndex(force: boolean = false): IndexResult {
    const startTime = Date.now();

    if (force) {
      this.db.reset();
    }

    const scanner = new FileScanner(this.projectRoot, this.config);
    const scannedFiles = scanner.scan();

    const existingFiles = this.db.getAllFiles();
    const existingMap = new Map<string, FileRecord>();
    for (const f of existingFiles) {
      existingMap.set(f.path, f);
    }

    const scannedPathSet = new Set<string>();
    let updatedCount = 0;
    let newCount = 0;

    for (const scanned of scannedFiles) {
      scannedPathSet.add(scanned.absolutePath);
      const existing = existingMap.get(scanned.absolutePath);

      // Check if file is unchanged (matching hash and mtime)
      if (existing && existing.hash === scanned.hash && !force) {
        continue;
      }

      this.indexSingleFile(scanned, existing?.id);
      if (existing) {
        updatedCount++;
      } else {
        newCount++;
      }
    }

    // Handle deleted files
    let removedCount = 0;
    for (const existing of existingFiles) {
      if (!scannedPathSet.has(existing.path)) {
        this.db.deleteFile(existing.path);
        removedCount++;
      }
    }

    // Build dependency edges
    const depBuilder = new DependencyBuilder(this.db);
    depBuilder.buildAllDependencies();

    // Index Git activity metadata when git is present
    this.indexGitActivity();

    // Set last indexed timestamp
    this.db.setMetadata("last_indexed_at", new Date().toISOString());
    this.db.setMetadata("project_root", this.projectRoot);

    const durationMs = Date.now() - startTime;
    return {
      indexedFiles: newCount,
      updatedFiles: updatedCount,
      removedFiles: removedCount,
      durationMs,
      totalFiles: scannedFiles.length,
    };
  }

  private indexSingleFile(scanned: ScannedFile, existingId?: number): void {
    let sourceContent = "";
    try {
      sourceContent = readFileSync(scanned.absolutePath, "utf-8");
    } catch {
      return;
    }

    const parsed = this.parserRegistry.parse(sourceContent, scanned.relativePath);

    if (existingId) {
      this.db.clearFileData(existingId);
    }

    const fileRecord: FileRecord = {
      path: scanned.absolutePath,
      relative_path: scanned.relativePath,
      language: parsed.language,
      size_bytes: scanned.sizeBytes,
      hash: scanned.hash,
      mtime_ms: scanned.mtimeMs,
      package_name: scanned.packageName,
      is_test: scanned.isTest ? 1 : 0,
      ast_summary: parsed.astSummary,
      indexed_at: Date.now(),
    };

    const fileId = this.db.upsertFile(fileRecord);
    if (!fileId) return;

    // Insert symbols
    const symbols = parsed.symbols.map((s) => ({
      file_id: fileId,
      name: s.name,
      kind: s.kind,
      line_start: s.lineStart,
      line_end: s.lineEnd,
      is_exported: s.isExported ? 1 : 0,
      signature: s.signature,
      docstring: s.docstring,
    }));
    this.db.insertSymbols(symbols);

    // Insert imports
    const imports = parsed.imports.map((i) => ({
      file_id: fileId,
      imported_symbol: i.importedSymbol,
      source_module: i.sourceModule,
    }));
    this.db.insertImports(imports);

    // Insert exports
    const exports = parsed.exports.map((e) => ({
      file_id: fileId,
      symbol_name: e.symbolName,
      is_default: e.isDefault ? 1 : 0,
      line_number: e.lineNumber,
    }));
    this.db.insertExports(exports);
  }

  private indexGitActivity(): void {
    const gitDir = join(this.projectRoot, ".git");
    if (!existsSync(gitDir)) return;

    try {
      // Get recent 20 commits with modified files
      const gitLogOutput = execSync(
        'git log -n 20 --pretty=format:"COMMIT:%H|%an|%at" --name-status',
        { cwd: this.projectRoot, encoding: "utf-8", timeout: 2000 }
      );

      const lines = gitLogOutput.split("\n");
      let currentHash: string | null = null;
      let currentAuthor: string | null = null;
      let currentTimestamp = Date.now();

      const gitRecords: Array<{ file_id: number; commit_hash: string; author: string; commit_time_ms: number; change_type: string }> = [];

      for (const line of lines) {
        if (line.startsWith("COMMIT:")) {
          const parts = line.substring(7).split("|");
          currentHash = parts[0] || null;
          currentAuthor = parts[1] || null;
          currentTimestamp = parts[2] ? parseInt(parts[2], 10) * 1000 : Date.now();
        } else if (line.trim().length > 0) {
          const [changeType, relPath] = line.trim().split(/\s+/);
          if (relPath) {
            const fileRec = this.db.getFileByPath(relPath);
            if (fileRec && fileRec.id && currentHash) {
              gitRecords.push({
                file_id: fileRec.id,
                commit_hash: currentHash,
                author: currentAuthor || "Unknown",
                commit_time_ms: currentTimestamp,
                change_type: changeType || "M",
              });
            }
          }
        }
      }

      this.db.insertGitActivity(gitRecords);
    } catch {
      // Git failure should fail open silently
    }
  }
}
