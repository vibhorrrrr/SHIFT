# Security Requirements

## Secrets
- Never commit API keys, passwords, tokens, private keys, or production credentials.
- Do not print secret values in logs, summaries, screenshots, or reports.
- Use the repository's established environment-variable and secret-management approach.
- Keep example environment files limited to placeholder values.

## Authentication and authorization
- Enforce access control on the server for protected operations.
- Do not trust client-provided user IDs, roles, prices, ownership, or permissions.
- Apply least privilege.
- Protect session and token handling according to the framework's established practices.

## Input and data
- Validate and constrain untrusted input.
- Use parameterized queries or safe ORM APIs.
- Encode output appropriately to prevent injection.
- Avoid exposing personal or sensitive data unnecessarily.
- Apply safe upload limits and file validation if uploads exist.

## Dependencies and configuration
- Avoid unnecessary packages.
- Review dependency purpose and maintenance status before adding one.
- Do not disable security controls to make development easier.
- Keep debug features and verbose errors out of production.

## Security-sensitive changes
For authentication, authorization, payments, personal data, file uploads, or external integrations:
1. Trace the full data flow.
2. Identify trust boundaries.
3. Add relevant negative tests.
4. Review logs and error responses for data leakage.
5. Summarise remaining risks honestly.
