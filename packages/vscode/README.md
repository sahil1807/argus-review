# Argus PR Review

VSCode extension for reviewing and managing security issues detected by Argus PR analysis tool.

## Features

- **Security Issue Explorer**: View all security issues detected by Argus in a tree view
- **Severity Grouping**: Issues organized by severity (Critical, Warnings, Info)
- **Issue Selection**: Select individual issues to post to GitHub
- **Auto-refresh**: Automatically refresh when SARIF file changes
- **AI Integration**: Copy AI prompts for suggested fixes
- **Direct Navigation**: Click on issues to jump to the relevant code

## Installation

1. Copy the extension to your VSCode extensions folder or install from VSIX
2. Reload VSCode
3. The Argus icon will appear in the activity bar

## Configuration

Configure the extension in VSCode settings:

- `argus.sarifPath`: Path to Argus SARIF output file (default: `./argus-output.sarif`)
- `argus.autoRefresh`: Auto-refresh when SARIF file changes (default: `true`)

## Usage

1. Run Argus analysis on your codebase to generate a SARIF file
2. Open the Argus view from the activity bar
3. Review issues grouped by severity
4. Click on an issue to view it in the editor
5. Use checkboxes to select issues for posting to GitHub
6. Right-click for additional options:
   - Copy AI Prompt
   - Edit Comment
   - Toggle Selection

## Commands

- `Argus: Refresh Issues` - Manually refresh the issue list
- `Argus: Post Selected Issues to GitHub` - Post selected issues (integration required)
- `Argus: Post All Critical Issues` - Automatically select and post all critical issues

## Requirements

- VSCode 1.85.0 or higher
- Argus CLI tool to generate SARIF output

## Development

```bash
# Install dependencies
npm install

# Compile TypeScript
npm run compile

# Watch mode for development
npm run watch
```

## License

MIT
