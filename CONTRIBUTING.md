# Contributing to Argus

Thanks for contributing. This guide documents how to propose changes safely and efficiently.

## Development Setup

```bash
git clone https://github.com/sahil1807/argus-review.git
cd argus-review
npm install
```

## Local Commands

From repository root:

```bash
npm run build
npm test
```

CLI package only:

```bash
npm run build --workspace=packages/cli
npm test --workspace=packages/cli
```

VSCode package only:

```bash
npm run compile --workspace=packages/vscode
npm run lint --workspace=packages/vscode
```

## Branch and PR Flow

1. Create a focused branch from `main`.
2. Keep changes scoped to one concern.
3. Update docs when behavior changes.
4. Open a PR using the PR template.

## Engineering Expectations

- Keep TypeScript strict and avoid `any` unless justified.
- Prefer safe argument-based command execution over shell interpolation.
- Add or update tests for behavior changes.
- Preserve backward compatibility for the public CLI where possible.

## Commit Guidance

Use clear, descriptive commit messages. Conventional Commit style is preferred.

Examples:

- `feat(cli): add SARIF output flag`
- `fix(pr-fetcher): prevent unsafe gh invocation`
- `docs(readme): clarify CI usage`

## Reporting Issues

Use GitHub issue templates for bugs and feature requests.

For security reports, follow `SECURITY.md`.

## Community

By participating, you agree to follow `CODE_OF_CONDUCT.md`.
