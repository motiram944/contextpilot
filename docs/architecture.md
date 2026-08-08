# ContextPilot Architecture

ContextPilot is a production-grade, local-first Claude Code plugin for **adaptive per-prompt project-context routing**. It solves one critical problem: injecting strictly relevant project architecture and file context before Claude processes any user prompt.

```
┌─────────────────────────────────────────────────────────────┐
│                      User Prompt                            │
└─────────────────────────────┬───────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│       Claude Code Hook: UserPromptSubmit (< 150ms)           │
│   (Fail-Open Protection: Try/Catch + Timeout Guard)        │
└─────────────────────────────┬───────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                    Intent Classifier                        │
│  - Deterministic heuristics (read/debug/modify/test/etc.)    │
│  - Extracts symbols, paths, domains, and keywords           │
└─────────────────────────────┬───────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│               Local SQLite Index & Graph                    │
│  - Files, Symbols, Imports, Exports, Dependency Edges       │
│  - Bounded BFS Traversal (maxDependencyDepth = 2)           │
└─────────────────────────────┬───────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│             Deterministic Multi-Factor Ranker                │
│  - Semantic + Symbol + Graph + Path + Test + Git + Domain   │
│  - Generates transparent reason breakdown for every file    │
└─────────────────────────────┬───────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                   Context Budget Manager                    │
│  - Fits within maxContextTokens (default 4000 tokens)        │
│  - Structural summarization for large files                 │
└─────────────────────────────┬───────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│              Injected <CONTEXT_PILOT> Packet                │
└─────────────────────────────────────────────────────────────┘
```

---

## 1. Zero Network & Privacy Guarantee

ContextPilot runs entirely locally on the developer's machine:
- No remote LLM calls for intent classification or ranking.
- No source code or prompts ever leave the machine (`telemetry = false` by default).
- SQLite operates in WAL mode directly within `.contextpilot/` or `${CLAUDE_PLUGIN_DATA}`.

---

## 2. SQLite Database Schema

The local SQLite index stores relational representations of the codebase:
- `files`: File paths, sizes, hashes, modification timestamps, and AST summaries.
- `symbols`: Classes, interfaces, functions, methods, types, and enums with line numbers and export flags.
- `imports`: Source module specifiers and resolved references.
- `exports`: Exported symbol identifiers and default export indicators.
- `dependency_edges`: Directed edges representing callers, callees, re-exports, and test associations.
- `git_activity`: Recent commit activity to prioritize active development files.
- `feedback_events`: Local aggregate metrics comparing predicted files against tool executions.

---

## 3. Strict Fail-Open Safety

Claude Code must never be blocked if an internal plugin error occurs:
- If SQLite is locked, database corrupted, or prompt unparseable, ContextPilot catches the exception, logs debug info, and exits immediately with code `0`.
- Claude continues with normal execution without interruption.
