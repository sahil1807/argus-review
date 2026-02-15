import { Issue } from '../types';
import * as fs from 'fs/promises';
import * as path from 'path';

/**
 * SARIF Formatter with AI Fix Prompts
 *
 * Generates SARIF 2.1.0 format with enhanced properties including:
 * - AI fix prompts for automated remediation
 * - Rule violations and security context
 * - Detailed fix requirements
 */
export class SARIFFormatter {
  /**
   * Generate AI fix prompt for an issue
   * Creates a detailed, contextual prompt for LLM-based fixing
   */
  private static generateAIFixPrompt(issue: Issue): string {
    const parts: string[] = [];

    // Header
    parts.push(`Please fix the ${issue.severity} issue in the following code:`);
    parts.push('');

    // Location context
    parts.push(`File: ${issue.location.file}`);
    if (issue.location.line) {
      parts.push(`Line: ${issue.location.line}`);
    }
    parts.push('');

    // Issue description
    parts.push(`Issue: ${issue.title}`);
    parts.push(issue.description);
    parts.push('');

    // Code snippet if available
    if (issue.codeSnippet) {
      parts.push('Current code:');
      parts.push('```');
      parts.push(issue.codeSnippet);
      parts.push('```');
      parts.push('');
    }

    // Impact
    if (issue.impact) {
      parts.push(`Impact: ${issue.impact}`);
      parts.push('');
    }

    // Requirements based on category
    parts.push('Requirements:');
    const requirements = this.getFixRequirements(issue);
    requirements.forEach((req) => parts.push(`- ${req}`));
    parts.push('');

    // Suggestion if available
    if (issue.suggestion) {
      parts.push('Suggested approach:');
      parts.push(issue.suggestion);
      parts.push('');
    }

    // Fix example if available
    if (issue.fixExample) {
      parts.push('Example fix:');
      parts.push('```');
      parts.push(issue.fixExample);
      parts.push('```');
      parts.push('');
    }

    // Final instructions
    parts.push('Please provide:');
    parts.push('1. The corrected code');
    parts.push('2. Explanation of changes');
    parts.push('3. Any additional considerations');

    return parts.join('\n');
  }

  /**
   * Get fix requirements based on issue category
   */
  private static getFixRequirements(issue: Issue): string[] {
    const baseRequirements = [
      'Maintain existing functionality',
      'Follow project coding standards',
      'Add appropriate comments if needed',
    ];

    const categoryRequirements: Record<string, string[]> = {
      security: [
        'Use secure coding practices',
        'Validate and sanitize all inputs',
        'Follow OWASP guidelines',
        'Add security comments explaining the fix',
      ],
      performance: [
        'Optimize for time and space complexity',
        'Avoid unnecessary computations',
        'Consider caching where appropriate',
        'Profile the changes if possible',
      ],
      architecture: [
        'Maintain proper separation of concerns',
        'Follow SOLID principles',
        'Ensure modularity and reusability',
        'Document architectural decisions',
      ],
      'cross-module-impact': [
        'Check all dependent modules',
        'Update related interfaces',
        'Maintain backward compatibility',
        'Add integration tests',
      ],
      'technical-debt': [
        'Refactor for better maintainability',
        'Remove code smells',
        'Update documentation',
        'Add unit tests for coverage',
      ],
    };

    const categoryReqs = categoryRequirements[issue.category] || [];
    return [...baseRequirements, ...categoryReqs];
  }

  /**
   * Get rule violation context
   */
  private static getRuleViolated(issue: Issue): string {
    const ruleMap: Record<string, string> = {
      security: 'OWASP Security Guidelines',
      performance: 'Performance Best Practices',
      architecture: 'SOLID Principles & Design Patterns',
      'cross-module-impact': 'Module Coupling & Cohesion',
      'technical-debt': 'Code Quality Standards',
    };

    return ruleMap[issue.category] || 'Code Review Standards';
  }

  /**
   * Generate SARIF output with AI fix prompts
   */
  static toSARIF(
    issues: Issue[],
    prUrl: string,
    toolVersion: string = '2.0.0'
  ): any {
    return {
      $schema:
        'https://raw.githubusercontent.com/oasis-tcs/sarif-spec/master/Schemata/sarif-schema-2.1.0.json',
      version: '2.1.0',
      runs: [
        {
          tool: {
            driver: {
              name: 'Argus PR Review',
              version: toolVersion,
              informationUri: 'https://github.com/sahil1807/argus-review',
              rules: this.extractRules(issues),
            },
          },
          results: issues.map((issue, idx) => {
            const result: any = {
              ruleId: this.createRuleId(issue, idx),
              level: this.mapSeverityToSARIF(issue.severity),
              message: {
                text: issue.title,
                markdown: this.createMarkdownMessage(issue),
              },
              locations: [
                {
                  physicalLocation: {
                    artifactLocation: {
                      uri: issue.location.file,
                      uriBaseId: '%SRCROOT%',
                    },
                    region: {
                      startLine: issue.location.line || 1,
                      startColumn: 1,
                      endLine: issue.location.endLine || issue.location.line || 1,
                    },
                  },
                },
              ],
              properties: {
                category: issue.category,
                severity: issue.severity,
                impact: issue.impact,
                ruleViolated: this.getRuleViolated(issue),
                aiFixPrompt: this.generateAIFixPrompt(issue),
              },
            };

            // Add fixes array if suggestion is available
            if (issue.suggestion || issue.fixExample) {
              result.fixes = [
                {
                  description: {
                    text: issue.suggestion || 'See AI fix prompt for details',
                    markdown: issue.fixExample
                      ? `${issue.suggestion}\n\n\`\`\`\n${issue.fixExample}\n\`\`\``
                      : issue.suggestion,
                  },
                },
              ];
            }

            return result;
          }),
          invocations: [
            {
              executionSuccessful: true,
              toolExecutionNotifications: [],
            },
          ],
          originalUriBaseIds: {
            '%SRCROOT%': {
              uri: 'file:///',
            },
          },
        },
      ],
    };
  }

  /**
   * Create markdown message for issue
   */
  private static createMarkdownMessage(issue: Issue): string {
    const parts: string[] = [];

    parts.push(`**${issue.title}**`);
    parts.push('');
    parts.push(issue.description);
    parts.push('');

    if (issue.impact) {
      parts.push(`**Impact:** ${issue.impact}`);
      parts.push('');
    }

    if (issue.suggestion) {
      parts.push(`**Suggestion:** ${issue.suggestion}`);
      parts.push('');
    }

    if (issue.codeSnippet) {
      parts.push('**Current Code:**');
      parts.push('```');
      parts.push(issue.codeSnippet);
      parts.push('```');
    }

    return parts.join('\n');
  }

  /**
   * Extract unique rules from issues
   */
  private static extractRules(
    issues: Issue[]
  ): Array<{ id: string; name: string; shortDescription: { text: string }; fullDescription?: { text: string } }> {
    const rulesMap = new Map<string, { name: string; description: string; category: string }>();

    issues.forEach((issue, idx) => {
      const ruleId = this.createRuleId(issue, idx);
      if (!rulesMap.has(ruleId)) {
        rulesMap.set(ruleId, {
          name: issue.title,
          description: issue.description,
          category: issue.category,
        });
      }
    });

    return Array.from(rulesMap.entries()).map(([id, rule]) => ({
      id,
      name: rule.name,
      shortDescription: {
        text: `${rule.category} issue: ${rule.name}`,
      },
      fullDescription: {
        text: rule.description,
      },
    }));
  }

  /**
   * Create unique rule ID for an issue
   */
  private static createRuleId(issue: Issue, idx: number): string {
    const categoryPrefix = issue.category.substring(0, 3).toUpperCase();
    const severityPrefix = issue.severity.substring(0, 1).toUpperCase();
    return `${categoryPrefix}-${severityPrefix}-${idx.toString().padStart(3, '0')}`;
  }

  /**
   * Map severity to SARIF level
   */
  private static mapSeverityToSARIF(severity: 'critical' | 'warning' | 'info'): string {
    switch (severity) {
      case 'critical':
        return 'error';
      case 'warning':
        return 'warning';
      case 'info':
        return 'note';
      default:
        return 'none';
    }
  }

  /**
   * Save SARIF to file
   */
  static async saveToFile(
    issues: Issue[],
    prUrl: string,
    outputPath: string,
    toolVersion: string = '2.0.0'
  ): Promise<string> {
    const sarif = this.toSARIF(issues, prUrl, toolVersion);

    // Ensure output directory exists
    const dir = path.dirname(outputPath);
    await fs.mkdir(dir, { recursive: true });

    // Write SARIF file
    await fs.writeFile(outputPath, JSON.stringify(sarif, null, 2), 'utf-8');

    return outputPath;
  }

  /**
   * Generate SARIF file in default location
   */
  static async generate(
    issues: Issue[],
    prUrl: string,
    outputDir: string
  ): Promise<string> {
    // Generate filename from PR URL
    const prMatch = prUrl.match(/\/pull\/(\d+)/);
    const prNumber = prMatch ? prMatch[1] : 'unknown';
    const filename = `argus-review-pr${prNumber}.sarif`;
    const outputPath = path.join(outputDir, filename);

    return this.saveToFile(issues, prUrl, outputPath);
  }
}
