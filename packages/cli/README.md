# PR Review CLI - Architect-Level GitHub PR Reviews

Personal tool for conducting deep, architect-level GitHub PR reviews using your existing Claude Code or Codex subscription.

## Key Features

- 🔗 **PR-first**: Review any GitHub PR by URL
- 🤖 **Use your subscription**: Works with Claude Code or Codex CLI (no API costs!)
- 🏗️ **Architecture-focused**: SOLID, design patterns, coupling/cohesion
- 🔒 **Security analysis**: SQL injection, XSS, auth issues
- ⚡ **Performance**: Algorithm complexity, N+1 queries, caching
- 🔗 **Cross-module impact**: Breaking changes, dependencies
- 📊 **Dual output**: Beautiful terminal + detailed markdown
- 🎯 **Customizable**: Project-specific rules via `.cursorrules`

## How It Works

```
1. You provide GitHub PR URL
   ↓
2. Tool fetches PR using `gh` CLI
   ↓
3. Builds architect-level review prompt
   ↓
4. Invokes `claude` or `codex` CLI (your subscription)
   ↓
5. Parses structured JSON response
   ↓
6. Beautiful formatted output (terminal + markdown)
```

**No API costs!** Uses your existing Claude Code or Codex subscription.

## Prerequisites

1. **GitHub CLI** (`gh`): https://cli.github.com/
   ```bash
   brew install gh  # macOS
   sudo apt install gh  # Ubuntu
   ```

2. **Claude Code** OR **Codex**:
   - Claude Code: https://claude.com/claude-code
   - Codex: Your existing installation

3. **Node.js 18+**

## Installation

```bash
cd dev-tools/pr-review
npm install
npm run build

# Optional: Link globally
npm link
```

## Setup

### 1. Authenticate GitHub CLI

```bash
gh auth login
```

### 2. Check Available Tools

```bash
npm run review -- check
```

You should see:
```
🔍 Tool Availability:

GitHub CLI (gh):     ✅ Available
Claude Code:         ✅ Available
Codex:               ❌ Not found

✅ All required tools are available!
```

## Usage

### Basic PR Review

Argus supports multiple URL formats for convenience:

```bash
# Full GitHub URL
argus https://github.com/org/repo/pull/123

# Shorthand format
argus org/repo#123

# Just the PR number (when in git repo)
argus #123
argus 123

# Interactive mode (wizard)
argus

# Force Codex for this run
argus https://github.com/org/repo/pull/123 --tool codex
```

### Quick Review with Saved Defaults

After your first review, Argus will prompt you to save your preferences (focus areas, rigor level, model). You can then skip the wizard on future reviews:

```bash
# Use saved defaults (skips wizard)
argus https://github.com/org/repo/pull/456 --use-defaults

# Or from interactive menu, select "Quick review (use saved defaults) ⚡"

# View saved defaults
argus defaults show

# Clear saved defaults
argus defaults clear
```

### CI/CD Mode (Non-Interactive)

```bash
# Quick analysis with exit code for CI
argus https://github.com/org/repo/pull/123 --quick --fail-on critical

# Export to file
argus https://github.com/org/repo/pull/123 --quick --output review.md

# JSON output
argus https://github.com/org/repo/pull/123 --quick --json

# Run CI review with Codex
argus https://github.com/org/repo/pull/123 --quick --tool codex --fail-on critical
```

### Custom Output

```bash
# Custom output directory
pr-review https://github.com/org/repo/pull/123 --output ./my-reviews

# Terminal only (no markdown file)
pr-review https://github.com/org/repo/pull/123 --no-file

# Verbose mode
pr-review https://github.com/org/repo/pull/123 --verbose
```

### Initialize Config File

```bash
pr-review init
```

Creates `.codereview.json`:
```json
{
  "aiTool": "claude",
  "outputDir": "./reviews",
  "focusAreas": [
    "architecture",
    "security",
    "performance",
    "cross-module-impact",
    "technical-debt"
  ],
  "customRules": [
    "Follow the repository pattern for database access",
    "Use dependency injection for all services"
  ]
}
```

## Example Output

### Terminal

```
╔═══════════════════════════════════════════════════════════╗
║ 🏗️  Architecture Review - feat/user-auth-refactor        ║
╚═══════════════════════════════════════════════════════════╝

📊 Summary
────────────────────────────────────────────────────────────
Branch: feat/add-caching → main
Files Changed: 8
Lines: +324 -89

Overall: ✅ GOOD
Issues: 0 critical  2 warnings  6 passed

Key Highlights:
  • Well-structured caching implementation
  • Good separation of concerns
  • Minor optimization opportunities

⚡ WARNINGS (2)
────────────────────────────────────────────────────────────
🟡 1. Cache Key Collision Risk [PERFORMANCE]
   → src/cache/redis-client.ts:42
   Current key generation may cause collisions with similar inputs

   Impact: Could lead to incorrect cache hits
   Fix: Use a more robust key generation strategy (hash user ID + query params)

🟡 2. Missing Error Handling [TECHNICAL-DEBT]
   → src/services/user-service.ts:78
   Redis connection failures not handled

   Impact: Service will crash if Redis is unavailable
   Fix: Add try-catch with fallback to direct database query

💡 Recommendations
────────────────────────────────────────────────────────────
  • Consider adding cache invalidation strategy for user updates
  • Add monitoring for cache hit/miss ratios
  • Document cache TTL decisions in code comments

📄 Full review saved: ./reviews/review-2026-01-31-pr-123.md
```

### Markdown File

Detailed report saved with:
- Executive summary
- All issues categorized by severity
- Code snippets
- Suggested fixes
- Changed files list
- PR metadata

## Configuration

### Project-Level Config

Create `.codereview.json` in your project root:

```json
{
  "aiTool": "claude",
  "outputDir": "./reviews",
  "focusAreas": ["architecture", "security", "performance"],
  "customRules": [
    "Always use the repository pattern",
    "Follow DDD principles for domain logic",
    "API responses must use standard envelope format"
  ]
}
```

### Custom Rules Files

The tool automatically reads from:
- `.cursorrules`
- `.windsurfrules`
- `.github/review-guidelines.md`
- `ARCHITECTURE.md`

Example `.cursorrules`:
```markdown
# Architecture Guidelines

- Use dependency injection for all services
- Follow the repository pattern for data access
- Implement proper error handling with Result types
- API endpoints must validate all inputs
- No business logic in controllers
```

## What Gets Reviewed

### Architecture Patterns
- SOLID principles
- Design patterns (proper usage, anti-patterns)
- Separation of concerns
- Coupling & cohesion
- Abstraction levels
- Domain-driven design
- API design

### Security
- Input validation
- SQL injection risks
- XSS vulnerabilities
- Authentication/authorization
- Secret management
- Sensitive data exposure

### Performance
- Algorithm complexity (O(n²) issues)
- Database query optimization
- N+1 query problems
- Memory leaks
- Caching opportunities
- Bundle size (frontend)

### Cross-Module Impact
- Breaking changes
- Dependency modifications
- Interface compatibility
- Shared state changes
- Integration effects

### Technical Debt
- Code duplication
- Complexity (cyclomatic complexity)
- Naming conventions
- Documentation quality
- Test coverage
- Error handling patterns
- Code smells

## Advanced Usage

### Create Shell Alias

Add to `~/.zshrc` or `~/.bashrc`:

```bash
alias argus='npx argus-review'
```

Then from anywhere:
```bash
pr-review https://github.com/org/repo/pull/123
```

### Review Private Repos

Make sure you're authenticated with `gh`:
```bash
gh auth login
```

The tool inherits your `gh` authentication.

### CI/CD Integration (Future)

```yaml
# .github/workflows/pr-review.yml
name: Architect Review
on: pull_request

jobs:
  review:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v2
      - name: Run PR Review
        run: pr-review ${{ github.event.pull_request.html_url }}
```

## Workflow Examples

### Before Approving PR

```bash
# Review a team member's PR
argus https://github.com/org/repo/pull/456

# Check for critical issues
# Review output
# Add comments to PR if needed
```

### Daily Architecture Review

```bash
# Review all PRs from your team
gh pr list | while read number _; do
  pr-review $number
done
```

### Pre-Merge Checklist

```bash
pr-review <pr-url> --verbose

# If exit code 1 → critical issues found
# If exit code 0 → safe to merge
```

## Troubleshooting

### "GitHub CLI (gh) not found"

Install GitHub CLI:
```bash
brew install gh  # macOS
sudo apt install gh  # Ubuntu
```

### "No AI tools found"

Install Claude Code or Codex:
- Claude Code: https://claude.com/claude-code
- Codex: Check your installation

Verify with:
```bash
claude --version
# or
codex --version
```

### "Failed to fetch PR"

Make sure you're authenticated:
```bash
gh auth status
```

If not authenticated:
```bash
gh auth login
```

### "Failed to parse AI response"

The AI tool didn't return valid JSON. This can happen if:
- The PR is too large (>100 files)
- The AI tool timed out
- The prompt was unclear

Try again with `--verbose` to see the raw response.

### PR Too Large

For very large PRs (100+ files), consider:
- Reviewing in smaller chunks
- Focusing on specific focus areas only
- Breaking the PR into smaller PRs

## Cost

**FREE!** Uses your existing Claude Code or Codex subscription.

No additional API costs, no per-PR charges.

## Privacy & Security

- ✅ PR data fetched via `gh` CLI (your GitHub authentication)
- ✅ Processed locally by your Claude Code/Codex installation
- ✅ No third-party services
- ✅ No data storage or logging
- ✅ Reviews saved only on your filesystem

## Comparison with Commercial Tools

| Feature | This Tool | CodeRabbit | Bito | Qodo |
|---------|-----------|------------|------|------|
| Cost | $0 (use your subscription) | ~$19/user/month | ~$15/user/month | Enterprise pricing |
| Privacy | 100% local | Cloud-based | Cloud/On-prem | Cloud/On-prem |
| Customization | Full control | Limited | Medium | High |
| Architecture Focus | ✅ Built for it | Partial | Partial | Yes |
| Your Rules | ✅ `.cursorrules` | Limited | Yes | Yes |
| GitHub Integration | Via `gh` CLI | Native | Native | Native |

## Development

```bash
# Install dependencies
npm install

# Run in development mode
npm run dev

# Build
npm run build

# Watch mode
npm run watch
```

## Project Structure

```
dev-tools/pr-review/
├── src/
│   ├── pr-index.ts           # Main CLI entry point
│   ├── pr-fetcher.ts          # GitHub PR fetcher (gh CLI)
│   ├── ai-invoker.ts          # Claude/Codex CLI invoker
│   ├── pr-prompts.ts          # Review prompt builder
│   ├── response-parser.ts     # JSON response parser
│   ├── pr-config.ts           # Configuration loader
│   ├── types.ts               # TypeScript interfaces
│   └── formatters/
│       ├── terminal.ts        # Terminal output
│       └── markdown.ts        # Markdown file generator
├── dist/                      # Compiled output
├── reviews/                   # Generated reviews
└── package.json
```

## Future Enhancements

Potential additions:
- Batch review multiple PRs
- Trend tracking across PRs
- Integration with Jira/Linear
- Custom report templates
- PR comment posting
- Interactive TUI mode

## License

MIT

---

**Built with:** TypeScript, GitHub CLI, Claude Code/Codex
**Version:** 2.0.0
