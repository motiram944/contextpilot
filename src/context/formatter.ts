import type { BudgetAllocation } from "../budget/budget-manager.js";
import type { PromptIntent } from "../intent/classifier.js";
import type { DatabaseManager } from "../storage/database.js";

export class ContextPacketFormatter {
  public static formatPacket(
    intent: PromptIntent,
    budget: BudgetAllocation,
    db: DatabaseManager
  ): string {
    const sections: string[] = [];

    // 1. Task classification
    const actionStr = intent.action.toUpperCase();
    const domainsStr = intent.domains.length > 0 ? intent.domains.join(", ") : "general";
    const entitiesStr = intent.entities.length > 0 ? intent.entities.join(", ") : "none identified";
    sections.push(`Task classification:
Action: ${actionStr} | Domain: ${domainsStr} | Target Entities: ${entitiesStr}`);

    // 2. Relevant architecture
    const packages = new Set<string>();
    for (const item of budget.selectedFiles) {
      if (item.rankedResult.candidate.file.package_name) {
        packages.add(item.rankedResult.candidate.file.package_name);
      }
    }
    const pkgStr = packages.size > 0 ? ` (Packages: ${Array.from(packages).join(", ")})` : "";
    sections.push(`Relevant architecture:
Adaptive context routed ${budget.totalFiles} key files (~${budget.totalTokens} tokens) targeting ${domainsStr} domain${pkgStr}.`);

    // 3. Relevant files
    const fileEntries: string[] = [];
    for (const item of budget.selectedFiles) {
      const exp = item.rankedResult.explanation;
      const reasons = exp.reasons.slice(0, 3).join("; ");
      const header = `- \`${item.relativePath}\` (score: ${exp.score}, reasons: ${reasons})`;
      const content = item.isSummarized
        ? `  ${item.contentOrSummary.split("\n").join("\n  ")}`
        : `  \`\`\`\n  ${item.contentOrSummary.split("\n").slice(0, 80).join("\n  ")}\n  \`\`\``;
      fileEntries.push(`${header}\n${content}`);
    }
    sections.push(`Relevant files:\n${fileEntries.length > 0 ? fileEntries.join("\n\n") : "No matching files identified within threshold."}`);

    // 4. Relevant symbols
    const symbolEntries: string[] = [];
    for (const item of budget.selectedFiles) {
      const topSymbols = item.rankedResult.candidate.symbols.filter((s) => s.is_exported).slice(0, 4);
      for (const s of topSymbols) {
        const sig = s.signature ? ` — \`${s.signature}\`` : "";
        symbolEntries.push(`- \`${s.name}\` (${s.kind}) in \`${item.relativePath}:${s.line_start}\`${sig}`);
      }
    }
    sections.push(`Relevant symbols:\n${symbolEntries.length > 0 ? symbolEntries.join("\n") : "No exported symbol signatures relevant to query."}`);

    // 5. Relevant tests
    const testEntries: string[] = [];
    for (const item of budget.selectedFiles) {
      if (item.rankedResult.candidate.file.is_test) {
        testEntries.push(`- \`${item.relativePath}\` (Test suite, score: ${item.rankedResult.explanation.score})`);
      }
    }
    sections.push(`Relevant tests:\n${testEntries.length > 0 ? testEntries.join("\n") : "No direct test files included in top context budget."}`);

    // 6. Project constraints
    const constraints: string[] = [
      "- Local Context Routing: Deterministic retrieval with bounded dependency depth (maxDepth=2).",
      "- Privacy: Zero source code leaves machine; telemetry disabled.",
    ];
    const claudeMd = db.getFileByPath("CLAUDE.md");
    if (claudeMd) {
      constraints.push("- CLAUDE.md rules are active in project root.");
    }
    sections.push(`Project constraints:\n${constraints.join("\n")}`);

    // 7. Dependency relationships
    const edges: string[] = [];
    const allEdges = db.getAllDependencyEdges();
    const selectedPaths = new Set(budget.selectedFiles.map((f) => f.relativePath));

    for (const e of allEdges) {
      if (selectedPaths.has(e.source_path) || selectedPaths.has(e.target_path)) {
        edges.push(`- \`${e.source_path}\` -> \`${e.target_path}\` (${e.edge_type}, weight: ${e.weight})`);
        if (edges.length >= 6) break;
      }
    }
    sections.push(`Dependency relationships:\n${edges.length > 0 ? edges.join("\n") : "No cross-module dependency edges for selected context."}`);

    return `<CONTEXT_PILOT>\n\n${sections.join("\n\n")}\n\n</CONTEXT_PILOT>`;
  }
}
