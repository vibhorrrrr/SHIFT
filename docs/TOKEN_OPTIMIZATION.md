# Token and Cost Optimization

## Objective
Minimise unnecessary model usage while preserving correctness, maintainability, security, and a working result.

## Context discipline
- Use `CLAUDE.md` and `docs/PROJECT_CONTEXT.md` as the entry point.
- Search for relevant symbols before reading large files.
- Read only the smallest useful range of code.
- Reuse context already established in the current session.
- Do not repeatedly inspect unchanged files unless new evidence requires it.
- Keep notes factual and compact; do not paste entire files into summaries.

## Agent discipline
- Delegate only independent tasks with clear boundaries.
- Give each agent a concise task brief and only relevant context.
- Avoid multiple agents researching or implementing the same thing.
- Require concise completion reports.
- Keep concurrency proportional to task size; more agents can increase cost and integration work.

## Output discipline
- No unsolicited tutorials, lengthy explanations, or repeated plans.
- Prefer concise diffs and targeted edits.
- Do not generate documentation that has no maintenance or user value.
- Avoid unnecessary dependencies, abstractions, and speculative refactors.

## Tool discipline
- Prefer targeted search, tests, lint, and type-check commands.
- Do not run expensive full-suite checks after every tiny edit unless risk warrants it.
- Run broader validation before completion.
- Do not run the same command repeatedly without a reason.

## Important trade-off
Do not optimise for the smallest token count at any cost. A token-saving shortcut that causes bugs, security gaps, or repeated debugging increases total cost. Optimise for the least total effort required to deliver a verified result.
