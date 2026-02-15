# Argus

Architect-level GitHub PR reviews powered by your existing Claude Code or Codex CLI subscription.

[![CI](https://github.com/sahil1807/argus-review/actions/workflows/ci.yml/badge.svg)](https://github.com/sahil1807/argus-review/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/argus-review.svg)](https://www.npmjs.com/package/argus-review)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

Project site: https://sahil1807.github.io/argus-review/

## Why Argus

Argus is designed for teams that want stronger PR quality without new API spend.

- Use existing subscriptions of Claude Code or Codex
- Evaluate diffs directly in the terminal or with VSCode/SARIF workflows
- Talk to your code through Claude Code or Codex and get structured review output

## What It Does

```text
You provide a PR reference
  -> Argus fetches diff + metadata via GitHub CLI
  -> Builds a structured architect-level prompt
  -> Invokes Claude Code or Codex CLI
  -> Produces actionable issues, recommendations, and optional exports
```

## Core Capabilities

- Architecture-focused review: coupling/cohesion, SOLID, module boundaries, design fit
- Security checks: auth flaws, injection risk, unsafe data handling, exposed secrets
- Performance checks: expensive operations, query anti-patterns, caching opportunities
- Cross-module impact analysis: breaking changes, integration and compatibility concerns
- Output formats: terminal, Markdown, JSON, SARIF
- Standards-aware prompting: `.argusrules`, `.cursorrules`, `.windsurfrules`, repo guidelines
- Remote standards loading from GitHub repositories
- Interactive review workflows for curated comment posting

## Install

### Prerequisites

1. Node.js 18+
2. GitHub CLI (`gh`) authenticated (`gh auth login`)
3. Claude Code or Codex CLI installed and authenticated

### npm

```bash
npm install -g argus-review
```

### Verify

```bash
argus --version
```

## Quick Start

```bash
# Full URL
argus https://github.com/org/repo/pull/123

# Shorthand
argus org/repo#123

# PR number from current git repo
argus 123
```

## Typical Workflows

### Interactive review (recommended)

```bash
argus https://github.com/org/repo/pull/123
```

### CI-friendly quick gate

```bash
argus https://github.com/org/repo/pull/123 --quick --fail-on critical
```

### Save report to file

```bash
argus https://github.com/org/repo/pull/123 --quick --output review.md
```

### Use saved defaults

```bash
argus https://github.com/org/repo/pull/123 --use-defaults
```

## Configuration

Create `.codereview.json` in your project root:

```json
{
  "aiTool": "claude",
  "outputDir": "./reviews",
  "focusAreas": ["architecture", "security", "performance"],
  "customRules": [
    "Use repository pattern for persistence",
    "API responses must follow the standard envelope"
  ]
}
```

### Rules Sources

Argus automatically reads from:

- `.argusrules`
- `.cursorrules` / `.windsurfrules`
- `.github/review-guidelines.md`
- `ARCHITECTURE.md`

### Remote Standards Example

```json
{
  "standardsSource": {
    "type": "github",
    "repo": "your-org/standards",
    "branch": "main",
    "path": "standards"
  }
}
```

## Privacy and Security Notes

- Argus sends PR context and prompts to the selected AI CLI tool on your machine.
- Review your organization policy before sending proprietary code to third-party AI tools.
- See `SECURITY.md` for vulnerability reporting.

## Packages

| Package | Purpose |
| --- | --- |
| `packages/cli` | Main `argus` command-line tool |
| `packages/vscode` | VSCode extension for review visualization and posting flows |

## Development

```bash
npm install
npm run build
npm test
```

- Contribution guide: `CONTRIBUTING.md`
- Support channels: `SUPPORT.md`
- Security process: `SECURITY.md`
- Changelog: `CHANGELOG.md`

## GitHub Pages

A lightweight project site is included in `docs/` and deploys through GitHub Pages workflow.

## License

MIT
