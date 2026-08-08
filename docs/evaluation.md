# ContextPilot Evaluation Methodology

ContextPilot incorporates an automated benchmark harness (`evals/runner.ts`) evaluated against 30 realistic software engineering tasks in `evals/benchmark.json`.

## Evaluated Metrics

1. **Precision @ Budget**: Fraction of files injected into the context packet that are part of the target task's expected file set.
2. **Recall @ Budget**: Fraction of expected task files that were successfully captured within the context packet.
3. **Token Reduction %**: Reduction in prompt context compared to loading the whole repository.
4. **Latency (ms)**: Total execution time for intent classification, SQLite retrieval, graph traversal, and packet formatting. Target is `< 150ms`.

## Running the Benchmark

```bash
npm run bench
```
