# ContextPilot Retrieval & Ranking Engine

## 1. Candidate Generation Sources

Candidates are sourced from 8 distinct channels:
1. **Exact Path Matches**: Exact matches or direct path segments extracted from user prompt.
2. **Symbol Matches**: Extracted PascalCase and camelCase symbols matched against indexed symbols.
3. **Keyword / Path Matches**: Semantic token matches across file paths and comments.
4. **Import/Export Relationships**: Immediate callers and callees connected through ES module imports.
5. **Dependency Graph Traversal**: Bounded 2-hop BFS traversal over directed dependency edges.
6. **Related Tests**: Automatically associated unit and integration test files.
7. **Recently Changed Files**: Git log activity within the last 24–168 hours.
8. **Project Rules**: Architectural documentation like `CLAUDE.md`, `README.md`, or architecture guidelines.

---

## 2. Deterministic Ranking Formula

```text
score =
    semanticMatch * 0.30
  + symbolMatch * 0.20
  + dependencyScore * 0.20
  + pathScore * 0.10
  + testRelevance * 0.08
  + recencyScore * 0.07
  + domainScore * 0.05
  - sizePenalty
```

* **`semanticMatch`** (Weight: 0.30): Proportion of prompt keywords matching file AST summary.
* **`symbolMatch`** (Weight: 0.20): Exact or substring match for classes, functions, and types.
* **`dependencyScore`** (Weight: 0.20): Bounded graph traversal decay (Hop 1 = 0.67, Hop 2 = 0.33).
* **`pathScore`** (Weight: 0.10): Match on relative path segments.
* **`testRelevance`** (Weight: 0.08): Boost for test files when intent is `test` or associated with target.
* **`recencyScore`** (Weight: 0.07): Git activity recency boost.
* **`domainScore`** (Weight: 0.05): Domain keyword alignment (auth, db, routing, ui, etc.).
* **`sizePenalty`** (Penalty: -0.05 to -0.10): Favor concise, dense files over monolithic blobs.

---

## 3. Explainability

Every retrieved candidate outputs a clear, human-readable reason list via `/contextpilot:explain`:

```text
AuthProvider.tsx
Score: 0.96
Reason:
- exact symbol match: 'AuthProvider'
- domain match: 'auth' architectural area
- direct dependency / caller of matched target
- recently modified file in Git history
```
