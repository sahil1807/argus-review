import { PRContext } from './pr-fetcher';
import { readFileSync } from 'fs';
import { join } from 'path';

export type ReviewTemplate = 'spec-review' | 'code-review' | 'schema-review';

export interface TemplateSelection {
  template: ReviewTemplate;
  reason: string;
  content: string;
}

export class TemplateSelector {
  /**
   * Select the appropriate review template based on PR content
   *
   * Rules:
   * 1. If PR has DATABASE_SCHEMA or schema files → schema-review
   * 2. If PR has spec/ docs → spec-review
   * 3. Otherwise → code-review
   */
  static selectTemplate(prContext: PRContext): TemplateSelection {
    const hasSchemaFiles = this.hasSchemaFiles(prContext);
    const hasSpecFiles = this.hasSpecFiles(prContext);

    let template: ReviewTemplate;
    let reason: string;

    // Priority 1: Schema review for database changes
    if (hasSchemaFiles) {
      template = 'schema-review';
      reason = 'PR modifies database schema files';
    }
    // Priority 2: Spec review for documentation/architecture
    else if (hasSpecFiles) {
      template = 'spec-review';
      reason = 'PR modifies specification/architecture documentation';
    }
    // Default: Code review
    else {
      template = 'code-review';
      reason = 'PR modifies implementation code';
    }

    const content = this.loadTemplate(template);

    return { template, reason, content };
  }

  /**
   * Check if PR has schema-related files
   */
  private static hasSchemaFiles(prContext: PRContext): boolean {
    return prContext.changedFiles.some(
      (file) =>
        file.path.includes('DATABASE_SCHEMA') ||
        file.path.includes('schema.prisma') ||
        file.path.includes('/schema/') ||
        file.path.includes('migrations/')
    );
  }

  /**
   * Check if PR has spec/documentation files
   */
  private static hasSpecFiles(prContext: PRContext): boolean {
    return prContext.changedFiles.some(
      (file) =>
        file.path.startsWith('spec/') ||
        file.path.includes('/spec/') ||
        file.path.startsWith('docs/spec/') ||
        file.path.includes('/docs/spec/') ||
        file.path.includes('ADR-') ||
        file.path.includes('ARCHITECTURE') ||
        file.path.includes('STATES.md')
    );
  }

  /**
   * Load template content from file
   */
  private static loadTemplate(template: ReviewTemplate): string {
    const templatePath = join(__dirname, 'templates', `${template}.md`);
    try {
      return readFileSync(templatePath, 'utf-8');
    } catch (error) {
      console.warn(`Warning: Could not load template ${template}, using default`);
      return this.getDefaultTemplate();
    }
  }

  /**
   * Fallback default template
   */
  private static getDefaultTemplate(): string {
    return `
# Code Review

Review the code for:
- Correctness and implementation quality
- Security vulnerabilities
- Performance issues
- Test coverage
- Best practices adherence

For each issue, provide detailed recommendations with examples.
`;
  }

  /**
   * Get template display name
   */
  static getTemplateDisplayName(template: ReviewTemplate): string {
    switch (template) {
      case 'spec-review':
        return 'Specification Review';
      case 'code-review':
        return 'Code Review';
      case 'schema-review':
        return 'Database Schema Review';
    }
  }
}
