# Architecture Diagram - GitHub Integration

## Component Flow

```
┌─────────────────────────────────────────────────────────────────┐
│                         VSCode UI Layer                          │
├─────────────────────────────────────────────────────────────────┤
│  • Tree View (IssueTreeProvider)                                │
│  • Command Palette                                               │
│  • Context Menus                                                 │
│  • Progress Notifications                                        │
└───────────────────────┬─────────────────────────────────────────┘
                        │
                        ├── User Actions
                        ├── • Select Issues
                        ├── • Click "Post Selected"
                        └── • Click "Post All Critical"
                        │
┌───────────────────────▼─────────────────────────────────────────┐
│                     Command Layer                                │
│                  (commands/postCommands.ts)                      │
├─────────────────────────────────────────────────────────────────┤
│  • postSelectedIssues()                                          │
│  • postAllCritical()                                             │
│  • updateComment()                                               │
│  • showPostStats()                                               │
│  • clearPostHistory()                                            │
└─────────┬──────────────────────┬────────────────────────────────┘
          │                      │
          │                      └─────────────────┐
          │                                        │
┌─────────▼───────────────┐           ┌───────────▼────────────┐
│   State Management      │           │   Comment Orchestrator  │
│ (state/postTracker.ts)  │           │ (github/commenter.ts)   │
├─────────────────────────┤           ├─────────────────────────┤
│ • Track posted comments │           │ • Parse PR URL          │
│ • Prevent duplicates    │           │ • Validate issues       │
│ • Detect changes        │           │ • Batch processing      │
│ • Store in .vscode/     │           │ • Progress tracking     │
└─────────────────────────┘           └───────┬─────────────────┘
                                              │
                        ┌─────────────────────┼─────────────────────┐
                        │                     │                     │
            ┌───────────▼────────┐  ┌─────────▼────────┐  ┌────────▼────────┐
            │  Comment Formatter │  │   PR Info Parser  │  │  GitHub API     │
            │  (formatters/)     │  │   (models/)       │  │  (github/api.ts)│
            ├────────────────────┤  ├──────────────────┤  ├─────────────────┤
            │ • Format markdown  │  │ • Parse PR URL   │  │ • POST comment  │
            │ • Add emojis       │  │ • Get commit SHA │  │ • Retry logic   │
            │ • Code snippets    │  │ • Path conversion│  │ • Rate limiting │
            │ • AI prompts       │  │ • Git operations │  │ • Error handling│
            └────────────────────┘  └──────────────────┘  └────────┬────────┘
                                                                     │
                                                                     │
                                    ┌────────────────────────────────▼────────┐
                                    │        GitHub Authentication              │
                                    │          (github/auth.ts)                 │
                                    ├───────────────────────────────────────────┤
                                    │ • Get token from gh CLI                   │
                                    │ • Cache in memory                         │
                                    │ • Validate auth status                    │
                                    └───────────────────┬───────────────────────┘
                                                        │
                                                        │
                                    ┌───────────────────▼───────────────────────┐
                                    │           External Systems                 │
                                    ├───────────────────────────────────────────┤
                                    │ • GitHub CLI (gh)                         │
                                    │ • GitHub REST API                         │
                                    │ • Git Repository                          │
                                    └───────────────────────────────────────────┘
```

## Data Flow

### 1. Posting Selected Issues

```
User selects issues → Command Handler
                           ↓
                    Get PR URL (config/prompt)
                           ↓
                    Validate authentication
                           ↓
                    Filter duplicates (PostTracker)
                           ↓
                    Show confirmation dialog
                           ↓
                    For each issue:
                      ├→ Parse PR URL → Extract owner/repo/number
                      ├→ Get commit SHA → From git workspace
                      ├→ Format comment → Markdown with code/prompts
                      ├→ Convert paths → Absolute to repo-relative
                      ├→ Post to GitHub → With retry logic
                      └→ Mark as posted → Update tracker
                           ↓
                    Show success summary
```

### 2. Comment Format Flow

```
ArgusIssue
    ↓
formatComment()
    ├→ Add severity emoji (🔴/🟡/🔵)
    ├→ Format title and description
    ├→ Add file location
    ├→ Include code snippet (if available)
    ├→ Add suggestion
    ├→ Generate AI prompt
    └→ Add VSCode deep link
    ↓
Markdown String
    ↓
GitHub API
    ↓
PR Review Comment
```

### 3. Error Handling Flow

```
API Call
    ↓
Try Request
    ├─ Success → Return comment ID
    │
    ├─ Rate Limited (429) → Wait for reset → Retry
    │
    ├─ Server Error (5xx) → Exponential backoff → Retry
    │
    ├─ Client Error (4xx) → Throw error (no retry)
    │
    └─ Network Error → Exponential backoff → Retry
    ↓
Max retries exceeded → Throw error with details
```

## Module Dependencies

```
extension.ts
    ├── commands/postCommands.ts
    │       ├── github/commenter.ts
    │       │       ├── github/api.ts
    │       │       │       └── github/auth.ts
    │       │       ├── models/prInfo.ts
    │       │       └── formatters/commentFormatter.ts
    │       └── state/postTracker.ts
    │
    ├── providers/issueTreeProvider.ts
    │       └── models/types.ts
    │
    └── providers/sarifParser.ts
            └── models/types.ts
```

## State Storage

```
Workspace Root
    └── .vscode/
            └── argus-posted.json
                    ├── version: "1.0.0"
                    └── comments: [
                            {
                              issueId: "file:line:title",
                              githubCommentId: 123456789,
                              postedAt: "2024-01-15T10:30:00Z",
                              commentHash: "abc123"
                            }
                        ]
```

## Configuration Flow

```
VSCode Settings (argus.*)
    ↓
workspace/user settings.json
    ├── argus.prUrl
    ├── argus.confirmBeforePosting
    ├── argus.sarifPath
    └── argus.autoRefresh
    ↓
Read by extension.ts
    ↓
Used by command handlers
```

## API Request Flow

```
POST /repos/{owner}/{repo}/pulls/{pull_number}/comments
    
Headers:
    Authorization: Bearer {gh_token}
    Accept: application/vnd.github+json
    X-GitHub-Api-Version: 2022-11-28
    
Body:
    {
      "body": "Formatted markdown comment",
      "commit_id": "sha",
      "path": "relative/path/to/file.ts",
      "line": 42
    }
    
Response (201 Created):
    {
      "id": 123456789,
      "url": "...",
      "html_url": "...",
      ...
    }
```

## TypeScript Interfaces

```typescript
// Core issue type
interface ArgusIssue {
  id: string;
  title: string;
  description: string;
  ruleViolated: string;
  level: 'critical' | 'warning' | 'info';
  suggestion: string;
  aiPrompt: string;
  file: string;
  line: number;
  codeSnippet?: string;
  selected: boolean;
}

// PR information
interface PRInfo {
  owner: string;
  repo: string;
  pullNumber: number;
  url: string;
  commitSha: string;
}

// Comment request
interface CommentRequest {
  owner: string;
  repo: string;
  pullNumber: number;
  body: string;
  commitId: string;
  path: string;
  line: number;
}

// Posted comment tracking
interface PostedComment {
  issueId: string;
  githubCommentId: number;
  postedAt: string;
  commentHash: string;
}
```

## Integration Points

### 1. VSCode Extension API
- Commands registration
- Tree view provider
- Progress notifications
- Configuration access
- Clipboard operations

### 2. GitHub CLI (gh)
- Token retrieval: `gh auth token`
- Authentication: `gh auth login`

### 3. GitHub REST API
- POST /repos/{owner}/{repo}/pulls/{pull_number}/comments
- PATCH /repos/{owner}/{repo}/pulls/comments/{comment_id}
- GET /rate_limit

### 4. Git Command Line
- Get commit SHA: `git rev-parse HEAD`
- Get branch: `git rev-parse --abbrev-ref HEAD`
- Get repo root: `git rev-parse --show-toplevel`

### 5. File System
- Read SARIF files
- Write tracking data (.vscode/argus-posted.json)
- Path resolution and validation
