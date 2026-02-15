/**
 * SARIF Parser
 * Parses SARIF JSON files and converts them to ArgusIssue objects
 */

import * as fs from 'fs';
import { ArgusIssue, SarifLog, SarifResult, IssueSeverity } from '../models/types';

export class SarifParser {
  /**
   * Parse a SARIF file and return an array of ArgusIssue objects
   */
  public static async parseFile(filePath: string): Promise<ArgusIssue[]> {
    try {
      const fileContent = await fs.promises.readFile(filePath, 'utf8');
      const sarifLog: SarifLog = JSON.parse(fileContent);
      return this.parseSarifLog(sarifLog);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new Error(`SARIF file not found: ${filePath}`);
      }
      throw new Error(`Failed to parse SARIF file: ${(error as Error).message}`);
    }
  }

  /**
   * Parse a SARIF log object
   */
  private static parseSarifLog(sarifLog: SarifLog): ArgusIssue[] {
    const issues: ArgusIssue[] = [];

    for (const run of sarifLog.runs) {
      const rules = new Map<string, { name?: string; description?: string; help?: string }>();

      // Build a lookup map for rules
      if (run.tool.driver.rules) {
        for (const rule of run.tool.driver.rules) {
          rules.set(rule.id, {
            name: rule.name || rule.shortDescription?.text,
            description: rule.fullDescription?.text || rule.shortDescription?.text,
            help: rule.help?.text
          });
        }
      }

      // Process each result
      for (const result of run.results) {
        const issue = this.parseResult(result, rules);
        if (issue) {
          issues.push(issue);
        }
      }
    }

    return issues;
  }

  /**
   * Parse a single SARIF result into an ArgusIssue
   */
  private static parseResult(
    result: SarifResult,
    rules: Map<string, { name?: string; description?: string; help?: string }>
  ): ArgusIssue | null {
    // Get the primary location
    const location = result.locations?.[0];
    if (!location?.physicalLocation) {
      return null; // Skip results without a physical location
    }

    const physicalLocation = location.physicalLocation;
    const filePath = physicalLocation.artifactLocation.uri;
    const line = physicalLocation.region?.startLine || 1;

    // Get rule information
    const ruleInfo = rules.get(result.ruleId) || {};
    const title = ruleInfo.name || result.ruleId;

    // Get description from various sources
    const description =
      result.message.text ||
      ruleInfo.description ||
      'No description available';

    // Get code snippet from context region or region
    const codeSnippet =
      physicalLocation.contextRegion?.snippet?.text ||
      physicalLocation.region?.snippet?.text;

    // Map SARIF level to our severity
    const level = this.mapSeverity(result.level || 'warning');

    // Extract suggestion and AI prompt from properties
    const suggestion =
      result.properties?.suggestion as string ||
      ruleInfo.help ||
      this.generateDefaultSuggestion(result);

    const aiPrompt =
      result.properties?.aiPrompt as string ||
      this.generateDefaultAIPrompt(title, description, codeSnippet);

    // Generate a unique ID
    const id = this.generateIssueId(result.ruleId, filePath, line);

    return {
      id,
      title,
      description,
      ruleViolated: result.ruleId,
      level,
      suggestion,
      aiPrompt,
      file: filePath,
      line,
      codeSnippet,
      selected: false
    };
  }

  /**
   * Map SARIF severity levels to our internal levels
   */
  private static mapSeverity(sarifLevel: string): IssueSeverity {
    switch (sarifLevel.toLowerCase()) {
      case 'error':
        return 'critical';
      case 'warning':
        return 'warning';
      case 'note':
      case 'none':
      default:
        return 'info';
    }
  }

  /**
   * Generate a unique issue ID
   */
  private static generateIssueId(ruleId: string, filePath: string, line: number): string {
    const normalized = `${ruleId}:${filePath}:${line}`;
    return Buffer.from(normalized).toString('base64').substring(0, 16);
  }

  /**
   * Generate a default suggestion if none is provided
   */
  private static generateDefaultSuggestion(result: SarifResult): string {
    if (result.fixes && result.fixes.length > 0) {
      return result.fixes[0].description.text;
    }
    return 'Review and fix the security issue according to best practices.';
  }

  /**
   * Generate a default AI prompt if none is provided
   */
  private static generateDefaultAIPrompt(
    title: string,
    description: string,
    codeSnippet?: string
  ): string {
    const parts = [
      `Analyze the following security issue: ${title}`,
      `\nDescription: ${description}`,
    ];

    if (codeSnippet) {
      parts.push(`\n\nCode snippet:\n\`\`\`\n${codeSnippet}\n\`\`\``);
    }

    parts.push('\n\nProvide a detailed explanation of:');
    parts.push('1. Why this is a security issue');
    parts.push('2. Potential impact and risks');
    parts.push('3. Recommended fix with code example');
    parts.push('4. Best practices to prevent similar issues');

    return parts.join('');
  }

  /**
   * Check if a file exists
   */
  public static async fileExists(filePath: string): Promise<boolean> {
    try {
      await fs.promises.access(filePath, fs.constants.F_OK);
      return true;
    } catch {
      return false;
    }
  }
}
