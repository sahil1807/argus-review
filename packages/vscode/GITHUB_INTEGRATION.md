# GitHub API Integration for Argus VSCode Extension

This document describes the GitHub API integration that enables posting Argus security issues directly to GitHub Pull Requests as review comments.

## Features

- **Post Selected Issues**: Post manually selected issues to a GitHub PR
- **Post All Critical**: Automatically post all critical severity issues
- **Duplicate Prevention**: Tracks posted comments to prevent duplicates
- **Comment Updates**: Update existing comments when issue details change
- **Progress Tracking**: Visual progress notifications during posting
- **Error Handling**: Comprehensive error handling with retry logic and rate limiting support
- **GitHub CLI Integration**: Uses `gh` CLI for secure authentication

## Prerequisites

1. **GitHub CLI**: Install and authenticate with GitHub CLI
   ```bash
   # Install gh CLI (if not already installed)
   brew install gh  # macOS
   # or visit https://cli.github.com/

   # Authenticate with GitHub
   gh auth login
   ```

2. **Git Repository**: Ensure your workspace is a git repository with a remote

3. **PR URL**: Configure the target PR URL in VSCode settings

## Configuration

Add these settings to your VSCode workspace or user settings:

```json
{
  "argus.prUrl": "https://github.com/owner/repo/pull/123",
  "argus.confirmBeforePosting": true
}
```

### Configuration Options

- **`argus.prUrl`** (string): GitHub PR URL for posting comments
  - Format: `https://github.com/owner/repo/pull/123` or `owner/repo#123`
  - Can be set per workspace or globally

- **`argus.confirmBeforePosting`** (boolean, default: `true`): Show confirmation dialog before posting comments

## Usage

### 1. Post Selected Issues

1. Open the Argus sidebar in VSCode
2. Check the boxes next to issues you want to post
3. Click the "Post Selected" button in the toolbar
4. Confirm the action when prompted

Alternatively, use the command palette:
```
Cmd+Shift+P > Argus: Post Selected Issues to GitHub
```

### 2. Post All Critical Issues

To quickly post all critical issues:

1. Click the "Post All Critical" button in the toolbar
2. All critical issues will be automatically selected and posted

Or via command palette:
```
Cmd+Shift+P > Argus: Post All Critical Issues
```

### 3. Update Existing Comments

If you modify an issue that has already been posted:

1. Right-click on the issue in the tree view
2. Select "Update GitHub Comment"
3. Confirm the update

### 4. View Posting Statistics

To see statistics about posted comments:

```
Cmd+Shift+P > Argus: Show Posting Statistics
```

This shows:
- Total posted comments
- Comments in last 24 hours
- Comments in last 7 days
- Oldest and newest posts

### 5. Clear Posting History

To reset the tracking and allow re-posting issues:

```
Cmd+Shift+P > Argus: Clear Posting History
```

## Comment Format

Comments are posted in a structured markdown format:

```markdown
### 🔴 Issue Title

**Issue:** Detailed description of the issue

**Rule Violated:** Rule name
**Severity:** CRITICAL
**File:** `path/to/file.ts:42`

**Code:**
```typescript
// Code snippet (if available)
```

---

**Suggestion:**
Recommended fix or action

---

**🤖 Fix with AI:**
<details>
<summary>Copy this prompt to Claude Code or your AI assistant</summary>

```
AI-ready prompt for fixing the issue
```

</details>

---
_🛡️ Posted by Argus • [Open in VSCode](vscode://file/...)_
```

## Architecture

### Module Structure

```
src/
├── github/
│   ├── auth.ts           # GitHub token retrieval via gh CLI
│   ├── api.ts            # GitHub REST API client
│   └── commenter.ts      # High-level comment orchestration
├── models/
│   ├── types.ts          # Core type definitions
│   └── prInfo.ts         # PR URL parsing and git operations
├── formatters/
│   └── commentFormatter.ts  # Markdown comment formatting
├── state/
│   └── postTracker.ts    # Posted comment tracking
└── commands/
    └── postCommands.ts   # VSCode command handlers
```

### Key Components

#### 1. Authentication (`github/auth.ts`)

- Retrieves GitHub token from `gh` CLI
- Caches token in memory for session
- Validates authentication status

#### 2. API Client (`github/api.ts`)

- Posts review comments to GitHub PRs
- Handles rate limiting with exponential backoff
- Retries failed requests (up to 3 attempts)
- Validates comment positions

#### 3. Comment Orchestrator (`github/commenter.ts`)

- Parses PR URLs and extracts repository info
- Converts file paths to repository-relative paths
- Formats comments using templates
- Batches multiple comment posts
- Validates issues before posting

#### 4. PR Information (`models/prInfo.ts`)

- Parses GitHub PR URLs (full or short format)
- Gets current commit SHA from workspace
- Converts absolute paths to repository-relative paths
- Validates workspace structure

#### 5. Comment Formatter (`formatters/commentFormatter.ts`)

- Formats issues into GitHub markdown
- Adds severity emojis
- Includes code snippets
- Generates AI fix prompts
- Creates VSCode deep links

#### 6. Post Tracker (`state/postTracker.ts`)

- Stores posted comment history in `.vscode/argus-posted.json`
- Prevents duplicate posts
- Tracks comment hashes for change detection
- Provides statistics

## Error Handling

The integration handles various error scenarios:

### Authentication Errors
- GitHub CLI not installed → Shows installation instructions
- Not authenticated → Prompts to run `gh auth login`

### Network Errors
- Connection failures → Automatic retry with backoff
- Rate limiting → Waits for rate limit reset (up to 1 minute)

### Validation Errors
- Invalid PR URL → Shows error with format examples
- File not in workspace → Filters out invalid issues
- Invalid line numbers → Shows validation errors

### Git Errors
- Not a git repository → Prompts to open a git workspace
- Cannot get commit SHA → Shows detailed error message

## Rate Limiting

GitHub API has rate limits:
- Authenticated requests: 5,000 per hour
- Review comments: No additional limits

The integration:
- Adds 500ms delay between comment posts
- Detects rate limit responses
- Waits for rate limit reset (if under 1 minute)
- Shows clear error messages when rate limited

## State Management

Posted comment state is stored in `.vscode/argus-posted.json`:

```json
{
  "version": "1.0.0",
  "comments": [
    {
      "issueId": "file.ts:42:Security_Issue",
      "githubCommentId": 123456789,
      "postedAt": "2024-01-15T10:30:00.000Z",
      "commentHash": "abc123"
    }
  ]
}
```

This file:
- Is workspace-specific (in `.vscode/` directory)
- Can be committed to version control (optional)
- Tracks which issues have been posted
- Enables duplicate prevention
- Supports comment update detection

## Troubleshooting

### "GitHub CLI is not authenticated"

Run:
```bash
gh auth login
```

### "Not a git repository"

Ensure you've opened a folder that is (or contains) a git repository.

### "Failed to get commit SHA"

Make sure you have at least one commit in your repository:
```bash
git log  # Should show commits
```

### "Invalid PR URL format"

Use one of these formats:
- Full URL: `https://github.com/owner/repo/pull/123`
- Short format: `owner/repo#123`

### Comments not appearing on PR

Check:
1. The commit SHA matches the PR's latest commit
2. The file paths are correct (relative to repository root)
3. The line numbers exist in the PR's changed files

### Rate limit errors

Wait for the rate limit to reset (shown in error message) or:
```bash
gh api rate_limit  # Check current rate limit status
```

## Development

### Adding New Features

1. **New comment formats**: Modify `formatters/commentFormatter.ts`
2. **Additional validation**: Update `github/commenter.ts`
3. **New commands**: Add to `commands/postCommands.ts` and `package.json`
4. **API enhancements**: Extend `github/api.ts`

### Testing

Test the integration with:
1. A test PR in a private repository
2. Various file paths and line numbers
3. Different severity levels
4. Error scenarios (invalid URLs, rate limiting, etc.)

## Security Considerations

- GitHub token is retrieved from `gh` CLI (never stored in code)
- Token is cached in memory only (not persisted)
- Uses GitHub's official REST API
- Respects rate limits
- No credentials in workspace files

## Future Enhancements

Potential improvements:
- Batch comment posting API (when available)
- Comment templates customization
- Integration with PR review workflows
- Support for updating posted comments
- Rich diff context in comments
- Comment thread management
