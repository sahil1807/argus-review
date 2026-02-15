import { ReviewResult } from './types';
import { PRContext } from './pr-fetcher';
import { writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';

export class ResponseParser {
  /**
   * Parse AI response and extract JSON
   */
  static async parse(response: string, context: PRContext, aiTool: string): Promise<ReviewResult> {
    // Always save the raw response for debugging/recovery
    const responseFile = join(tmpdir(), `argus-response-${Date.now()}.txt`);
    await writeFile(responseFile, response, 'utf-8').catch(() => {});

    // Try to extract JSON from the response
    const json = this.extractJSON(response);

    if (!json) {
      throw new Error(
        `Failed to parse AI response as JSON\n` +
        `Raw response saved to: ${responseFile}`
      );
    }

    try {
      // Try to parse, and if it fails, attempt to fix common issues
      let parsed;
      try {
        parsed = JSON.parse(json);
      } catch (firstError) {
        // Try fixing: For now, just save the files and let user manually fix
        // Auto-fixing JSON with code snippets is complex and error-prone
        throw firstError;
      }

      // Validate structure
      if (!parsed.summary || !parsed.issues || !parsed.recommendations) {
        throw new Error('Invalid response structure from AI');
      }

      // Convert PR context to Git context format for compatibility with existing formatters
      const gitContext = {
        branch: context.headBranch,
        baseBranch: context.baseBranch,
        diff: context.diff,
        changedFiles: context.changedFiles.map((f) => ({
          path: f.path,
          status: f.status,
          additions: f.additions,
          deletions: f.deletions,
          content: undefined,
        })),
        commitMessages: context.commits.map((c) => c.message),
        stats: context.stats,
      };

      return {
        timestamp: new Date(),
        context: gitContext,
        summary: {
          ...parsed.summary,
          criticalCount: parsed.summary.criticalCount || 0,
          warningCount: parsed.summary.warningCount || 0,
          passedCount: parsed.summary.passedCount || 0,
        },
        issues: parsed.issues.map((issue: any, index: number) => ({
          ...issue,
          id: issue.id || `issue-${index + 1}`,
        })),
        recommendations: parsed.recommendations || [],
        metadata: {
          model: aiTool,
          tokensUsed: undefined,
          duration: 0,
        },
      };
    } catch (error) {
      // Save the extracted JSON for debugging
      const debugFile = join(tmpdir(), `argus-parse-error-${Date.now()}.json`);
      await writeFile(debugFile, json, 'utf-8').catch(() => {});

      if (error instanceof Error) {
        // Extract position info if available
        const posMatch = error.message.match(/position (\d+)/);
        let contextSnippet = '';

        if (posMatch) {
          const pos = parseInt(posMatch[1], 10);
          const start = Math.max(0, pos - 100);
          const end = Math.min(json.length, pos + 100);
          contextSnippet = `\n\nContext around error:\n${json.substring(start, end)}\n...`;
        }

        throw new Error(
          `Failed to parse JSON response: ${error.message}${contextSnippet}\n\n` +
          `💾 Files saved:\n` +
          `   • Full response: ${responseFile}\n` +
          `   • Extracted JSON: ${debugFile}\n\n` +
          `💡 Tip: You can manually fix the JSON and use it for the review.\n` +
          `   Claude may have included unescaped quotes or newlines in strings.`
        );
      }
      throw error;
    }
  }

  /**
   * Extract JSON from response (handles markdown code blocks and other formatting)
   */
  private static extractJSON(response: string): string | null {
    // Try to find JSON in markdown code blocks
    // Use greedy match ([\s\S]*) to capture content up to the LAST closing fence,
    // since AI responses may contain embedded code fences (```typescript etc.) inside JSON string values
    const jsonBlockMatch =
      response.match(/```json\s*([\s\S]*)\s*```/) || response.match(/```\s*([\s\S]*)\s*```/);

    if (jsonBlockMatch) {
      return jsonBlockMatch[1].trim();
    }

    // Try to find raw JSON object
    const jsonObjectMatch = response.match(/\{[\s\S]*\}/);

    if (jsonObjectMatch) {
      return jsonObjectMatch[0].trim();
    }

    // If response is already clean JSON
    const trimmed = response.trim();
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      return trimmed;
    }

    return null;
  }

  /**
   * Validate that the response looks like valid JSON before parsing
   */
  static isValidJSON(text: string): boolean {
    try {
      JSON.parse(text);
      return true;
    } catch {
      return false;
    }
  }
}
