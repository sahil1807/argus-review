# Argus - The Hundred-Eyed Code Reviewer

AI-powered, architect-level GitHub PR reviews using your existing Claude Code or Codex subscription.

**No API costs.** Uses your CLI subscription directly.

## What It Does

```
You provide a GitHub PR URL
  -> Argus fetches the PR via `gh` CLI
  -> Builds an architect-level review prompt
  -> Invokes Claude Code or Codex CLI
  -> Outputs structured, actionable feedback
```

## Key Features

- **Architecture-focused** - SOLID principles, design patterns, coupling/cohesion
- **Security analysis** - SQL injection, XSS, auth issues, secret exposure
- **Performance** - Algorithm complexity, N+1 queries, caching opportunities
- **Cross-module impact** - Breaking changes, dependency analysis
- **Multiple formats** - Terminal output, Markdown reports, SARIF for VSCode
- **Custom rules** - Load project-specific standards from `.argusrules`, `.cursorrules`, or a GitHub repo
- **Smart caching** - 24-hour cache with diff-based invalidation
- **VSCode integration** - View issues inline with SARIF Viewer

## Prerequisites

1. **GitHub CLI** (`gh`): https://cli.github.com/
2. **Claude Code** or **Codex** CLI installed
3. **Node.js 18+**

## Installation

```bash
# From npm
npm install -g argus-review

# Or from source
git clone https://github.com/sahil1807/argus-review.git
cd argus-review
npm install
npm run build --workspace=packages/cli
npm link --workspace=packages/cli
```

## Usage

```bash
# Full GitHub URL
argus https://github.com/org/repo/pull/123

# Shorthand
argus org/repo#123

# Just PR number (when in a git repo)
argus 123

# Interactive mode
argus

# Quick mode for CI/CD
argus https://github.com/org/repo/pull/123 --quick --fail-on critical

# Use saved defaults (skip wizard)
argus https://github.com/org/repo/pull/123 --use-defaults

# Export to file
argus https://github.com/org/repo/pull/123 --quick --output review.md
```

## Configuration

Create `.codereview.json` in your project root:

```json
{
  "aiTool": "claude",
  "outputDir": "./reviews",
  "focusAreas": ["architecture", "security", "performance"],
  "customRules": [
    "Always use the repository pattern",
    "API responses must use standard envelope format"
  ]
}
```

### Custom Rules

Argus automatically reads from:
- `.argusrules` - Argus-specific rules
- `.cursorrules` / `.windsurfrules` - Editor rules
- `.github/review-guidelines.md`
- `ARCHITECTURE.md`

### Remote Standards

Load rules from a GitHub repository:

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

## Packages

| Package | Description |
|---------|-------------|
| [packages/cli](packages/cli/) | CLI tool (`argus` command) |
| [packages/vscode](packages/vscode/) | VSCode extension for inline issue viewing |

## Development

```bash
npm install              # Install all workspace dependencies
npm run build            # Build all packages
npm test                 # Test all packages
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for details.

## License

MIT
