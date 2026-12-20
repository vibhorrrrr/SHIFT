# Coding Standards

## First principle
Follow the conventions already established in the repository. This document supplements them; it does not justify rewriting the codebase.

## General
- Prefer simple, readable, maintainable solutions.
- Keep functions and modules focused.
- Use descriptive names consistent with the project.
- Avoid duplicated logic; extract shared code only when reuse is real.
- Handle loading, empty, error, and success states where applicable.
- Validate external input at system boundaries.
- Avoid silent failure and swallowed exceptions.
- Keep dependencies minimal and justify new ones.

## Frontend
- Reuse existing design tokens, components, and layout patterns.
- Maintain responsive behaviour and accessibility.
- Use semantic elements and clear interaction states.
- Avoid unnecessary global styles and one-off visual hacks.
- Do not introduce a second component or state-management system without a strong reason.

## Backend
- Keep transport, business logic, and persistence responsibilities appropriately separated according to existing architecture.
- Validate input and return consistent errors.
- Enforce authorization on the server, not only in the UI.
- Avoid leaking internal errors or sensitive data.

## Data and migrations
- Follow existing schema and migration conventions.
- Make migrations safe and reviewable.
- Consider existing data and rollback implications.
- Never assume production data can be discarded.

## Changes
- Avoid unrelated formatting churn.
- Preserve backwards compatibility unless a breaking change is requested.
- Update tests alongside behaviour changes.
