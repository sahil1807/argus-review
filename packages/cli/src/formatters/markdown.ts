import { ReviewResult, Issue } from '../types';

export class MarkdownFormatter {
  static format(result: ReviewResult, rulesChecked?: string[]): string {
    const sections: string[] = [];

    // Determine review type
    const reviewType = this.inferReviewType(result);

    // Title with review type
    sections.push(`# ${reviewType}: ${result.context.branch}`);
    sections.push('');

    // Metadata
    sections.push(this.formatMetadata(result, reviewType));

    // Executive Summary
    sections.push(this.formatExecutiveSummary(result));

    // Issues
    if (result.issues.length > 0) {
      sections.push(this.formatIssues(result));
    }

    // Recommendations
    if (result.recommendations.length > 0) {
      sections.push(this.formatRecommendations(result.recommendations));
    }

    // Schema Analysis (if schema changes detected)
    const schemaAnalysis = this.formatSchemaAnalysis(result);
    if (schemaAnalysis) {
      sections.push(schemaAnalysis);
    }

    // Changed Files
    sections.push(this.formatChangedFiles(result));

    // Rules Checked
    if (rulesChecked && rulesChecked.length > 0) {
      sections.push(this.formatRulesChecked(rulesChecked));
    }

    // Footer
    sections.push(this.formatFooter(result));

    return sections.join('\n');
  }

  private static formatMetadata(result: ReviewResult, reviewType: string): string {
    const { context, metadata } = result;
    const duration = (metadata.duration / 1000).toFixed(2);

    return `**Date:** ${result.timestamp.toISOString()}
**Review Type:** ${reviewType}
**Branch:** \`${context.branch}\` → \`${context.baseBranch}\`
**Files Changed:** ${context.stats.filesChanged}
**Lines:** +${context.stats.additions} / -${context.stats.deletions}
**Model:** ${metadata.model}
**Duration:** ${duration}s

---
`;
  }

  private static formatExecutiveSummary(result: ReviewResult): string {
    const { summary } = result;
    const badge = this.getOverallBadge(summary.overall);

    const lines = [
      '## Executive Summary',
      '',
      `**Overall Assessment:** ${badge}`,
      '',
      `- 🔴 **Critical Issues:** ${summary.criticalCount}`,
      `- 🟡 **Warnings:** ${summary.warningCount}`,
      `- ✅ **Passed Checks:** ${summary.passedCount}`,
      '',
    ];

    if (summary.highlights.length > 0) {
      lines.push('### Key Highlights', '');
      summary.highlights.forEach((highlight) => {
        lines.push(`- ${highlight}`);
      });
      lines.push('');
    }

    lines.push('---', '');

    return lines.join('\n');
  }

  private static formatIssues(result: ReviewResult): string {
    const criticalIssues = result.issues.filter((i) => i.severity === 'critical');
    const warnings = result.issues.filter((i) => i.severity === 'warning');
    const infos = result.issues.filter((i) => i.severity === 'info');

    const sections: string[] = ['## Issues', ''];

    if (criticalIssues.length > 0) {
      sections.push('### 🔴 Critical Issues', '');
      criticalIssues.forEach((issue, index) => {
        sections.push(this.formatIssue(issue, index + 1));
      });
    }

    if (warnings.length > 0) {
      sections.push('### 🟡 Warnings', '');
      warnings.forEach((issue, index) => {
        sections.push(this.formatIssue(issue, index + 1));
      });
    }

    if (infos.length > 0) {
      sections.push('### ℹ️ Informational', '');
      infos.forEach((issue, index) => {
        sections.push(this.formatIssue(issue, index + 1));
      });
    }

    sections.push('---', '');

    return sections.join('\n');
  }

  private static formatIssue(issue: Issue, number: number): string {
    const lines = [];

    // Extract labels/tags
    const labels = this.extractLabels(issue);
    const labelBadges = labels.map(l => `\`${l}\``).join(' ');

    // Title with labels
    lines.push(`#### ${number}. ${issue.title} ${labelBadges}`);
    lines.push('');

    // Location
    const locationStr = issue.location.line
      ? `${issue.location.file}:${issue.location.line}`
      : issue.location.file;
    lines.push(`**Location:** \`${locationStr}\``);
    lines.push('');

    // Description
    lines.push(`**Description:** ${issue.description}`);
    lines.push('');

    // Impact
    if (issue.impact) {
      lines.push(`**Impact:** ${issue.impact}`);
      lines.push('');
    }

    // Suggestion
    if (issue.suggestion) {
      lines.push(`**Suggested Fix:**`);
      lines.push('```');
      lines.push(issue.suggestion);
      lines.push('```');
      lines.push('');
    }

    // Code snippet
    if (issue.codeSnippet) {
      lines.push('**Code Snippet:**');
      lines.push('```');
      lines.push(issue.codeSnippet);
      lines.push('```');
      lines.push('');
    }

    // PR Comment (ready to post)
    if (issue.prComment) {
      lines.push('<details>');
      lines.push('<summary><strong>📝 Ready-to-Post PR Comment</strong> (Click to expand)</summary>');
      lines.push('');
      lines.push('```markdown');
      lines.push(issue.prComment);
      lines.push('```');
      lines.push('</details>');
      lines.push('');
    }

    // LLM Fix Prompt
    if (issue.llmFixPrompt) {
      lines.push('<details>');
      lines.push('<summary><strong>🤖 LLM Auto-Fix Prompt</strong> (Click to expand)</summary>');
      lines.push('');
      lines.push('```');
      lines.push(issue.llmFixPrompt);
      lines.push('```');
      lines.push('</details>');
      lines.push('');
    }

    // Fix Example
    if (issue.fixExample) {
      lines.push('<details>');
      lines.push('<summary><strong>✅ Fix Example</strong> (Click to expand)</summary>');
      lines.push('');
      lines.push('```prisma');
      lines.push(issue.fixExample);
      lines.push('```');
      lines.push('</details>');
      lines.push('');
    }

    return lines.join('\n');
  }

  private static formatRecommendations(recommendations: string[]): string {
    const lines = ['## 💡 Recommendations', ''];

    recommendations.forEach((rec) => {
      lines.push(`- ${rec}`);
    });

    lines.push('', '---', '');

    return lines.join('\n');
  }

  private static formatChangedFiles(result: ReviewResult): string {
    const { context } = result;
    const lines = ['## Changed Files', ''];

    context.changedFiles.forEach((file) => {
      const statusEmoji = this.getStatusEmoji(file.status);
      lines.push(`- ${statusEmoji} \`${file.path}\` (+${file.additions}/-${file.deletions})`);
    });

    lines.push('', '---', '');

    return lines.join('\n');
  }

  private static formatFooter(result: ReviewResult): string {
    return `---

*Review generated by Claude Code Review CLI*
*Powered by ${result.metadata.model}*
*Timestamp: ${result.timestamp.toISOString()}*
`;
  }

  private static getOverallBadge(overall: string): string {
    switch (overall) {
      case 'critical':
        return '🔴 **NEEDS WORK**';
      case 'warning':
        return '🟡 **REVIEW NEEDED**';
      case 'good':
        return '✅ **GOOD**';
      case 'excellent':
        return '🌟 **EXCELLENT**';
      default:
        return overall.toUpperCase();
    }
  }

  private static getStatusEmoji(status: string): string {
    switch (status) {
      case 'added':
        return '✨';
      case 'modified':
        return '📝';
      case 'deleted':
        return '🗑️';
      case 'renamed':
        return '📋';
      default:
        return '📄';
    }
  }

  private static extractLabels(issue: Issue): string[] {
    const labels: string[] = [issue.category];

    // Extract rule IDs
    const rulePatterns = [
      /\b(CRIT-\d+)\b/,
      /\b(SEC-\d+)\b/,
      /\b(TENANT-\d+)\b/,
      /\b(AUTH-\d+)\b/,
      /\b(HEX-\d+)\b/,
      /\b(DB-MIG-\d+)\b/,
      /\b(OPS-\d+)\b/,
      /\b(PERF-\d+)\b/,
      /\b(JOB-\d+)\b/,
      /\b(TS-\d+)\b/,
      /\b(DDD-\d+)\b/,
      /\b(FIN-ACC-\d+)\b/,
    ];

    const text = `${issue.title} ${issue.description}`;
    rulePatterns.forEach(pattern => {
      const match = text.match(pattern);
      if (match && !labels.includes(match[1])) {
        labels.push(match[1]);
      }
    });

    return labels;
  }

  private static inferReviewType(result: ReviewResult): string {
    const changedPaths = result.context.changedFiles.map(f => f.path);

    const hasSpecFiles = changedPaths.some(p => p.includes('/spec/') || p.includes('/ADR/'));
    const hasSchemaFiles = changedPaths.some(p =>
      p.includes('DATABASE_SCHEMA.md') || p.includes('schema.prisma') || p.includes('migration')
    );
    const hasDocsOnly = changedPaths.every(p => p.startsWith('docs/'));
    const hasCodeFiles = changedPaths.some(p =>
      p.endsWith('.ts') || p.endsWith('.js') || p.endsWith('.tsx') || p.endsWith('.jsx')
    );

    if (hasDocsOnly && hasSpecFiles) {
      return '📋 Specification Review';
    } else if (hasSchemaFiles) {
      return '🗄️ Schema Design Review';
    } else if (hasCodeFiles) {
      return '💻 Code Review';
    } else {
      return '🏗️ Architecture Review';
    }
  }

  private static formatSchemaAnalysis(result: ReviewResult): string | null {
    const changedPaths = result.context.changedFiles.map(f => f.path);
    const hasSchemaChanges = changedPaths.some(p =>
      p.includes('DATABASE_SCHEMA.md') || p.includes('schema.prisma') || p.includes('migration')
    );

    if (!hasSchemaChanges) {
      return null;
    }

    const lines = ['## 🗄️ Schema Design Analysis', ''];

    lines.push('This PR modifies database schema. Critical evaluation:', '');

    // Design Tradeoffs
    lines.push('### Design Tradeoffs', '');

    const schemaIssues = result.issues.filter(i =>
      i.title.toLowerCase().includes('schema') ||
      i.title.toLowerCase().includes('table') ||
      i.title.toLowerCase().includes('database') ||
      i.title.toLowerCase().includes('soft delete') ||
      i.title.toLowerCase().includes('decimal') ||
      i.title.toLowerCase().includes('audit')
    );

    if (schemaIssues.length > 0) {
      schemaIssues.forEach(issue => {
        lines.push(`- **${issue.title}**: ${issue.impact || issue.description}`);
      });
    } else {
      lines.push(`- ✅ No major schema design issues detected`);
    }

    lines.push('');

    // Schema Quality Score
    const score = this.calculateSchemaScore(result);
    lines.push('### Schema Quality Score', '');
    lines.push(`**Overall:** ${score}/10`, '');

    lines.push('', '---', '');

    return lines.join('\n');
  }

  private static calculateSchemaScore(result: ReviewResult): number {
    let score = 10;

    const criticalSchemaIssues = result.issues.filter(i =>
      i.severity === 'critical' &&
      (i.title.toLowerCase().includes('schema') ||
       i.title.toLowerCase().includes('database') ||
       i.title.toLowerCase().includes('soft delete') ||
       i.title.toLowerCase().includes('decimal') ||
       i.title.toLowerCase().includes('audit'))
    );

    score -= criticalSchemaIssues.length * 2;

    const warningSchemaIssues = result.issues.filter(i =>
      i.severity === 'warning' &&
      (i.title.toLowerCase().includes('schema') ||
       i.title.toLowerCase().includes('database'))
    );

    score -= warningSchemaIssues.length * 0.5;

    return Math.max(0, Math.min(10, score));
  }

  private static formatRulesChecked(rules: string[]): string {
    const lines = ['## 📋 Rules Checked', ''];
    lines.push(`This review evaluated the PR against **${rules.length} rules** from project standards:`, '');

    // Group by category
    const grouped = this.groupRulesByCategory(rules);

    Object.entries(grouped).forEach(([category, categoryRules]) => {
      lines.push(`**${category}** (${categoryRules.length} rules)`);
      categoryRules.forEach(rule => {
        lines.push(`- ${rule}`);
      });
      lines.push('');
    });

    lines.push('---', '');

    return lines.join('\n');
  }

  private static groupRulesByCategory(rules: string[]): Record<string, string[]> {
    const categories: Record<string, string[]> = {
      '🔴 Critical Rules': [],
      '🔒 Security': [],
      '🏢 Multi-Tenancy': [],
      '🛡️ Authorization': [],
      '🏗️ Architecture': [],
      '📘 TypeScript': [],
      '🗄️ Database': [],
      '⚙️ Operations': [],
      '⚡ Performance & Reliability': [],
      '💰 Financial Domain': [],
    };

    rules.forEach(rule => {
      if (rule.includes('CRIT-')) categories['🔴 Critical Rules'].push(rule);
      else if (rule.includes('SEC-')) categories['🔒 Security'].push(rule);
      else if (rule.includes('TENANT-')) categories['🏢 Multi-Tenancy'].push(rule);
      else if (rule.includes('AUTH-')) categories['🛡️ Authorization'].push(rule);
      else if (rule.includes('HEX-') || rule.includes('DDD-')) categories['🏗️ Architecture'].push(rule);
      else if (rule.includes('TS-')) categories['📘 TypeScript'].push(rule);
      else if (rule.includes('DB-MIG-')) categories['🗄️ Database'].push(rule);
      else if (rule.includes('OPS-')) categories['⚙️ Operations'].push(rule);
      else if (rule.includes('PERF-') || rule.includes('JOB-')) categories['⚡ Performance & Reliability'].push(rule);
      else if (rule.includes('FIN-ACC-')) categories['💰 Financial Domain'].push(rule);
      else categories['🏗️ Architecture'].push(rule);
    });

    // Remove empty categories
    Object.keys(categories).forEach(key => {
      if (categories[key].length === 0) {
        delete categories[key];
      }
    });

    return categories;
  }

  static generateFilename(branch: string): string {
    const date = new Date().toISOString().split('T')[0];
    const safeBranch = branch.replace(/[^a-zA-Z0-9-]/g, '-');
    return `review-${date}-${safeBranch}.md`;
  }
}
