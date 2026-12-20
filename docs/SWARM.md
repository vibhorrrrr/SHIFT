# Multi-Agent / Swarm Workflow

## Purpose
Use parallel agents only when independent work can genuinely proceed at the same time. A swarm is an execution strategy, not a goal.

## Orchestrator responsibilities
The primary Claude session is the technical lead. It must:
- Understand the requested outcome and repository conventions.
- Decompose work into bounded, independently verifiable tasks.
- Define shared interfaces and file ownership before delegation.
- Assign agents non-overlapping areas wherever possible.
- Review all changes and own integration, tests, and final acceptance.

## Suggested roles
Use only roles needed for the task:
- **Architect / orchestrator:** plan, contracts, integration.
- **Frontend:** UI implementation within assigned paths.
- **Backend:** APIs and business logic within assigned paths.
- **Data:** schema, migrations, queries, data access.
- **QA:** test strategy, regression cases, test execution.
- **Security reviewer:** review auth, permissions, validation, secrets, and sensitive flows.

Do not spawn every role by default. For many tasks, one agent or no subagents is optimal.

## Delegation contract
Every delegated task must specify:
1. Outcome and acceptance criteria.
2. Allowed files/directories.
3. Files or interfaces that must not be changed.
4. Dependencies and assumptions.
5. Required checks.
6. Expected concise report.

Agents must not:
- Change files outside their ownership without coordination.
- redefine shared interfaces independently;
- perform broad unrelated refactors;
- duplicate another agent's exploration;
- claim tests passed without running them.

## Parallelism limits
- Start with 2–4 agents for a substantial, separable task.
- Increase concurrency only when independent tasks remain and the environment supports it.
- Do not assume a phrase such as "mega swarm" enables a special execution mode. Use only agent/team capabilities actually available in the installed Claude Code environment.
- Avoid parallel edits to the same file. If shared-file work is unavoidable, assign it to one owner.

## Integration
1. Wait for delegated work to finish.
2. Inspect every diff; do not blindly accept agent output.
3. Resolve interface mismatches centrally.
4. Run integration tests and a production build.
5. Remove temporary scaffolding and duplicate code.
6. Update project context and task status.

## Agent report format
Keep reports compact:
- **Done:** one or two sentences.
- **Files:** paths changed.
- **Checks:** exact commands and outcomes.
- **Blockers:** only if any.
- **Handoff:** integration notes, if needed.
