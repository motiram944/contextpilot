import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import type { ContextPilotConfig } from "../config/config.js";

export interface ScannedFile {
  absolutePath: string;
  relativePath: string;
  sizeBytes: number;
  hash: string;
  mtimeMs: number;
  extension: string;
  packageName?: string;
  isTest: boolean;
}

export interface MonorepoInfo {
  isMonorepo: boolean;
  type: "npm" | "pnpm" | "yarn" | "nx" | "turbo" | "none";
  packages: Array<{ name: string; rootDir: string; relativeDir: string }>;
}

export class FileScanner {
  private projectRoot: string;
  private config: ContextPilotConfig;
  private monorepoInfo: MonorepoInfo;

  constructor(projectRoot: string, config: ContextPilotConfig) {
    this.projectRoot = resolve(projectRoot);
    this.config = config;
    this.monorepoInfo = this.detectMonorepo();
  }

  public getMonorepoInfo(): MonorepoInfo {
    return this.monorepoInfo;
  }

  public scan(): ScannedFile[] {
    const files: ScannedFile[] = [];
    this.walk(this.projectRoot, files);
    return files;
  }

  private walk(currentDir: string, results: ScannedFile[]): void {
    let entries: string[];
    try {
      entries = readdirSync(currentDir);
    } catch {
      return; // Fail open on permission error
    }

    for (const entry of entries) {
      const fullPath = join(currentDir, entry);
      const relPath = relative(this.projectRoot, fullPath);

      if (this.shouldIgnore(relPath, entry)) {
        continue;
      }

      let stat;
      try {
        stat = statSync(fullPath);
      } catch {
        continue;
      }

      if (stat.isDirectory()) {
        this.walk(fullPath, results);
      } else if (stat.isFile()) {
        // Skip files exceeding max size limit (e.g. 500KB)
        const sizeKb = stat.size / 1024;
        if (sizeKb > this.config.maxFileSizeKb) {
          continue;
        }

        const ext = `.${entry.split(".").pop() || ""}`.toLowerCase();
        // Support code and doc formats
        const supportedExts = [
          ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts",
          ".json", ".md", ".sql", ".py", ".go", ".rs", ".java", ".yaml", ".yml",
        ];

        if (supportedExts.includes(ext) || entry === "CLAUDE.md" || entry === "Dockerfile") {
          try {
            const content = readFileSync(fullPath);
            const hash = createHash("sha256").update(content).digest("hex");
            const pkgName = this.findPackageName(relPath);
            const isTest = this.isTestPath(relPath);

            results.push({
              absolutePath: fullPath,
              relativePath: relPath,
              sizeBytes: stat.size,
              hash,
              mtimeMs: Math.floor(stat.mtimeMs),
              extension: ext,
              packageName: pkgName,
              isTest,
            });
          } catch {
            // Fail open on read error
          }
        }
      }
    }
  }

  public shouldIgnore(relPath: string, basename: string): boolean {
    const normalized = relPath.replace(/\\/g, "/");
    const base = basename.toLowerCase();

    // Security & build filter rules
    for (const pattern of this.config.ignorePatterns) {
      if (pattern.startsWith("*.")) {
        const ext = pattern.substring(1);
        if (base.endsWith(ext)) return true;
      } else if (normalized === pattern || normalized.startsWith(`${pattern}/`) || normalized.includes(`/${pattern}/`)) {
        return true;
      } else if (base === pattern) {
        return true;
      }
    }

    // Security secrets filter
    if (
      base.startsWith(".env") ||
      base.endsWith(".pem") ||
      base.endsWith(".key") ||
      base.startsWith("credentials") ||
      base.includes("id_rsa")
    ) {
      return true;
    }

    return false;
  }

  private isTestPath(relPath: string): boolean {
    const norm = relPath.replace(/\\/g, "/").toLowerCase();
    return (
      norm.includes(".test.") ||
      norm.includes(".spec.") ||
      norm.includes("/__tests__/") ||
      norm.startsWith("tests/") ||
      norm.startsWith("test/") ||
      norm.includes("/fixtures/")
    );
  }

  private detectMonorepo(): MonorepoInfo {
    const pnpmWorkspace = join(this.projectRoot, "pnpm-workspace.yaml");
    const nxJson = join(this.projectRoot, "nx.json");
    const turboJson = join(this.projectRoot, "turbo.json");
    const rootPkgPath = join(this.projectRoot, "package.json");

    let type: MonorepoInfo["type"] = "none";
    if (existsSync(turboJson)) type = "turbo";
    else if (existsSync(nxJson)) type = "nx";
    else if (existsSync(pnpmWorkspace)) type = "pnpm";
    else if (existsSync(rootPkgPath)) {
      try {
        const pkg = JSON.parse(readFileSync(rootPkgPath, "utf-8"));
        if (pkg.workspaces) type = "npm";
      } catch {}
    }

    const packages: MonorepoInfo["packages"] = [];
    const searchDirs = ["packages", "apps", "libs", "services", "modules"];

    for (const dir of searchDirs) {
      const fullDir = join(this.projectRoot, dir);
      if (existsSync(fullDir)) {
        try {
          const subdirs = readdirSync(fullDir);
          for (const subdir of subdirs) {
            const subPkgPath = join(fullDir, subdir, "package.json");
            if (existsSync(subPkgPath)) {
              try {
                const subPkg = JSON.parse(readFileSync(subPkgPath, "utf-8"));
                packages.push({
                  name: subPkg.name || subdir,
                  rootDir: join(fullDir, subdir),
                  relativeDir: relative(this.projectRoot, join(fullDir, subdir)),
                });
              } catch {}
            }
          }
        } catch {}
      }
    }

    return {
      isMonorepo: packages.length > 0 || type !== "none",
      type,
      packages,
    };
  }

  private findPackageName(relPath: string): string | undefined {
    for (const pkg of this.monorepoInfo.packages) {
      if (relPath.startsWith(pkg.relativeDir)) {
        return pkg.name;
      }
    }
    return undefined;
  }
}
