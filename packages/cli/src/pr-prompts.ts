import { PRContext } from './pr-fetcher';
import { FocusArea } from './types';

export class PRReviewPrompts {
  static buildReviewPrompt(
    context: PRContext,
    focusAreas: FocusArea[],
    customRules?: string[],
    reviewTemplate?: string
  ): string {
    const sections = {
      architecture: this.getArchitectureSection(),
      security: this.getSecuritySection(),
      performance: this.getPerformanceSection(),
      'cross-module-impact': this.getCrossModuleImpactSection(),
      'technical-debt': this.getTechnicalDebtSection(),
    };

    const activeSections = focusAreas.map((area) => sections[area]).join('\n\n');

    const customRulesSection =
      customRules && customRules.length > 0
        ? `\n\n## Project Standards (CRITICAL - Must Check)\n\n${customRules.join('\n\n')}`
        : '';

    // Review template section
    const templateSection = reviewTemplate
      ? `\n\n## Review Template\n\n${reviewTemplate}\n\n---`
      : '';

    return `You are a principal software architect conducting a comprehensive code review for this project.

## Pull Request Context

**PR #${context.number}:** ${context.title}
**Author:** ${context.author}
**URL:** ${context.url}

**Branches:** ${context.headBranch} → ${context.baseBranch}

**Stats:**
- Files Changed: ${context.stats.filesChanged}
- Additions: +${context.stats.additions}
- Deletions: -${context.stats.deletions}

**Description:**
${context.description || 'No description provided'}

**Commits** (${context.commits.length}):
${context.commits.map((c) => `- ${c.sha}: ${c.message} (${c.author})`).join('\n')}

**Changed Files:**
${context.changedFiles.map((f) => `- ${f.path} (+${f.additions}/-${f.deletions})`).join('\n')}

---
${templateSection}

## Review Focus Areas

${activeSections}${customRulesSection}

---

## Code Changes (Diff)

\`\`\`diff
${context.diff}
\`\`\`

---

## Instructions

**CRITICAL:** You MUST respond with ONLY a valid JSON object. Do not include any markdown code blocks, explanations, or text outside the JSON.

Analyze this pull request from a principal architect's perspective and return a JSON object with this EXACT structure:

{
  "summary": {
    "overall": "critical" | "warning" | "good" | "excellent",
    "criticalCount": <number>,
    "warningCount": <number>,
    "passedCount": <number>,
    "highlights": ["key point 1", "key point 2"]
  },
  "issues": [
    {
      "id": "unique-id",
      "severity": "critical" | "warning" | "info",
      "category": "architecture" | "security" | "performance" | "cross-module-impact" | "technical-debt",
      "title": "Short issue title",
      "description": "Detailed explanation",
      "location": {
        "file": "path/to/file.ts",
        "line": 42
      },
      "impact": "What are the consequences?",
      "suggestion": "How to fix it"
    }
  ],
  "recommendations": [
    "High-level recommendation 1",
    "High-level recommendation 2"
  ]
}

**Important:**
- Be thorough but pragmatic
- Focus on architectural concerns, not trivial style issues
- **CRITICAL: Check all project standards rules explicitly**
- **CRITICAL: If custom project standards are provided, verify compliance with each rule**
- Only return the JSON object, nothing else
- Ensure the JSON is valid and parseable

**JSON Formatting Requirements (CRITICAL):**
- **ESCAPE all special characters in JSON strings:**
  - Newlines: Use \\n instead of literal newlines
  - Tabs: Use \\t instead of literal tabs
  - Quotes: Use \\" for double quotes inside strings
  - Backslashes: Use \\\\ for backslashes
- **Do NOT include literal newlines in string values** - always escape them as \\n
- **Code snippets in suggestions MUST use \\n for line breaks**
- Example: "suggestion": "Add this code:\\nconst x = 1;\\nconst y = 2;" (NOT with actual line breaks)
- The JSON parser is strict - one unescaped character will cause the entire review to fail`;
  }

  private static getArchitectureSection(): string {
    return `### Architecture Patterns & Principles
- **SOLID Principles**: Single Responsibility, Open/Closed, Liskov Substitution, Interface Segregation, Dependency Inversion
- **Design Patterns**: Appropriate usage, avoiding anti-patterns
- **Separation of Concerns**: Distinct modules/layers
- **Coupling & Cohesion**: Minimal coupling, maximum cohesion
- **Abstraction Levels**: Right level of abstraction
- **Domain-Driven Design**: Proper domain modeling
- **API Design**: Intuitive, consistent interfaces`;
  }

  private static getSecuritySection(): string {
    return `### Security & Safety
- **Input Validation**: Proper validation and sanitization
- **SQL Injection**: Safe query construction
- **XSS Vulnerabilities**: Proper escaping
- **Authentication/Authorization**: Security checks
- **Sensitive Data**: No hardcoded secrets, proper handling
- **Error Messages**: No sensitive information leakage`;
  }

  private static getPerformanceSection(): string {
    return `### Performance
- **Algorithm Complexity**: Avoid O(n²) or worse
- **Database Queries**: Efficient queries, proper indexing
- **N+1 Problems**: Batch operations
- **Memory Leaks**: Proper resource cleanup
- **Caching**: Appropriate caching strategies
- **Bundle Size**: Frontend impact`;
  }

  private static getCrossModuleImpactSection(): string {
    return `### Cross-Module Impact
- **Breaking Changes**: API compatibility
- **Dependency Changes**: Impact on other modules
- **Interface Contracts**: Backward compatibility
- **Shared State**: Side effects
- **Event Flow**: Message passing impact
- **Integration Points**: External systems`;
  }

  private static getTechnicalDebtSection(): string {
    return `### Technical Debt & Maintainability
- **Code Duplication**: DRY principle
- **Complexity**: Function/method complexity
- **Naming**: Clear, consistent names
- **Comments**: Necessary documentation
- **Test Coverage**: Critical paths covered
- **Error Handling**: Comprehensive and consistent
- **Code Smells**: Long methods, large classes, etc.`;
  }
}
