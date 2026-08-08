import { dirname, join, normalize } from "node:path";
import type { DatabaseManager, DependencyEdgeRecord, FileRecord, ImportRecord } from "../storage/database.js";

export class DependencyBuilder {
  private db: DatabaseManager;

  constructor(db: DatabaseManager) {
    this.db = db;
  }

  public buildAllDependencies(): void {
    const rawDb = this.db.getRawDb();
    if (!rawDb) return;

    const allFiles = this.db.getAllFiles();
    const fileByRelPath = new Map<string, FileRecord>();
    const fileByNormPath = new Map<string, FileRecord>();

    for (const f of allFiles) {
      fileByRelPath.set(f.relative_path, f);
      // Normalize without extension for easy module resolution
      const noExt = f.relative_path.replace(/\.[^/.]+$/, "");
      fileByNormPath.set(noExt, f);
    }

    const allImports = rawDb.prepare("SELECT * FROM imports").all() as ImportRecord[];
    const edges: DependencyEdgeRecord[] = [];

    for (const imp of allImports) {
      const sourceFile = allFiles.find((f) => f.id === imp.file_id);
      if (!sourceFile) continue;

      const resolvedFileId = this.resolveModule(
        imp.source_module,
        sourceFile.relative_path,
        fileByRelPath,
        fileByNormPath
      );

      if (resolvedFileId && resolvedFileId !== sourceFile.id) {
        // Update resolved_file_id in imports table
        rawDb.prepare("UPDATE imports SET resolved_file_id = ? WHERE id = ?").run(resolvedFileId, imp.id);

        edges.push({
          source_file_id: sourceFile.id!,
          target_file_id: resolvedFileId,
          edge_type: "import",
          weight: 1.0,
        });
      }
    }

    // Connect test files to source files
    for (const f of allFiles) {
      if (f.is_test) {
        const sourceCandidates = this.findSourceCandidatesForTest(f.relative_path, allFiles);
        for (const src of sourceCandidates) {
          if (src.id && f.id) {
            edges.push({
              source_file_id: f.id,
              target_file_id: src.id,
              edge_type: "test_of",
              weight: 0.8,
            });
          }
        }
      }
    }

    this.db.insertDependencyEdges(edges);
  }

  private resolveModule(
    sourceModule: string,
    sourceRelPath: string,
    byRelPath: Map<string, FileRecord>,
    byNormPath: Map<string, FileRecord>
  ): number | null {
    if (!sourceModule.startsWith(".") && !sourceModule.startsWith("@/") && !sourceModule.startsWith("~/")) {
      // Third party / node_modules package
      return null;
    }

    const sourceDir = dirname(sourceRelPath);
    let resolvedRel: string;

    if (sourceModule.startsWith("@/") || sourceModule.startsWith("~/")) {
      resolvedRel = normalize(sourceModule.replace(/^[@~]\//, "src/"));
    } else {
      resolvedRel = normalize(join(sourceDir, sourceModule));
    }

    // Exact match
    const exact = byRelPath.get(resolvedRel);
    if (exact && exact.id) return exact.id;

    // Extension variations (.ts, .tsx, .js, .jsx)
    const normRel = resolvedRel.replace(/\.[^/.]+$/, "");
    const matchNorm = byNormPath.get(normRel);
    if (matchNorm && matchNorm.id) return matchNorm.id;

    // Index file in directory: ./dir -> ./dir/index.ts
    const indexNorm = normalize(join(resolvedRel, "index"));
    const matchIndex = byNormPath.get(indexNorm);
    if (matchIndex && matchIndex.id) return matchIndex.id;

    return null;
  }

  private findSourceCandidatesForTest(testRelPath: string, allFiles: FileRecord[]): FileRecord[] {
    const testBase = testRelPath
      .split("/")
      .pop()
      ?.replace(/\.(test|spec)\.[^/.]+$/, "") || "";

    if (!testBase) return [];

    return allFiles.filter(
      (f) => !f.is_test && f.relative_path.includes(testBase)
    );
  }
}
