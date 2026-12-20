# Testing and Verification

## Before testing
Inspect the repository's actual scripts, CI configuration, and test framework. Use existing commands; do not invent them.

## Test levels
- **Focused tests:** run tests covering the changed module or behaviour.
- **Integration tests:** run when APIs, persistence, authentication, or module boundaries change.
- **Static checks:** run linting and type checks where configured.
- **Build:** run the production build for changes that can affect compilation or bundling.
- **Regression checks:** verify nearby existing workflows that could be affected.

## Test design
- Test expected behaviour and important edge cases.
- Include invalid input, empty states, permission failures, and error paths where relevant.
- Avoid brittle tests that assert implementation details unnecessarily.
- Do not weaken or delete tests merely to make a build pass.

## Reporting
State:
- Exact command executed.
- Pass/fail result.
- Relevant failure summary.
- Checks not run and why.

Never claim a check passed if it was not executed. If the environment prevents a check, state that limitation explicitly.
