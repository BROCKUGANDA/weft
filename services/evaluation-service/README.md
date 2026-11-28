# WEFT Evaluation Service

Real evaluation suites and candidate comparisons for the Arena.

- `EvaluationEngine.runSuite()` executes each case against each candidate through a
  `CandidateRunner` (which delegates to the Python agent runtime in production).
- Scores are computed from **measured** latency, tokens, cost, retries, tool calls and
  evidence. The engine never generates a performance number of its own.
- All nine adversarial scenarios are explicit transformations recorded with the case:
  missing context, conflicting evidence, invalid source content, prompt injection,
  tool failure, provider timeout, rate limiting, malformed tool output, and
  unauthorized action attempt.
- `summarize()` / `compare()` derive pass rate and averages from recorded results;
  `exportComparison()` emits a machine-readable comparison with a schema version.

```bash
npm run typecheck -w services/evaluation-service
npm test -w services/evaluation-service   # 8 offline tests
```
