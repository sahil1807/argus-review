import { VSCodeIntegration } from '../argus/vscode-integration';
import { SARIFFormatter } from '../output/sarif-formatter';
import { Issue } from '../types';

/**
 * Tests for VSCode Integration
 *
 * Run these tests to verify:
 * 1. VSCode extension detection works
 * 2. SARIF output includes AI prompts
 * 3. Installation prompts appear correctly
 */

describe('VSCodeIntegration', () => {
  describe('isVSCodeInstalled', () => {
    it('should detect if VSCode is installed', async () => {
      const result = await VSCodeIntegration.isVSCodeInstalled();
      expect(typeof result).toBe('boolean');
    });
  });

  describe('getStatus', () => {
    it('should return status object with all fields', async () => {
      const status = await VSCodeIntegration.getStatus();
      expect(status).toHaveProperty('vscode');
      expect(status).toHaveProperty('sarifViewer');
      expect(status).toHaveProperty('argusExtension');
      expect(typeof status.vscode).toBe('boolean');
      expect(typeof status.sarifViewer).toBe('boolean');
      expect(typeof status.argusExtension).toBe('boolean');
    });
  });

  describe('extension detection', () => {
    it('should detect SARIF Viewer extension', async () => {
      const hasVSCode = await VSCodeIntegration.isVSCodeInstalled();
      if (hasVSCode) {
        const result = await VSCodeIntegration.isSARIFViewerInstalled();
        expect(typeof result).toBe('boolean');
      }
    });

    it('should detect Argus extension', async () => {
      const hasVSCode = await VSCodeIntegration.isVSCodeInstalled();
      if (hasVSCode) {
        const result = await VSCodeIntegration.isArgusExtensionInstalled();
        expect(typeof result).toBe('boolean');
      }
    });
  });
});

describe('SARIFFormatter', () => {
  const mockIssue: Issue = {
    id: 'test-1',
    severity: 'critical',
    category: 'security',
    title: 'SQL Injection Risk',
    description: 'The query builder concatenates user input directly into SQL queries',
    location: {
      file: 'src/db/query.ts',
      line: 142,
      endLine: 145,
    },
    impact: 'High risk - allows attackers to execute arbitrary SQL commands',
    suggestion: 'Use parameterized queries instead of string concatenation',
    codeSnippet: 'const query = `SELECT * FROM users WHERE id = ${userId}`;',
    fixExample: 'const query = db.prepare("SELECT * FROM users WHERE id = ?");\nquery.run(userId);',
  };

  describe('toSARIF', () => {
    it('should generate valid SARIF 2.1.0 structure', () => {
      const sarif = SARIFFormatter.toSARIF([mockIssue], 'https://github.com/org/repo/pull/123');

      expect(sarif).toHaveProperty('$schema');
      expect(sarif.version).toBe('2.1.0');
      expect(sarif.runs).toHaveLength(1);
      expect(sarif.runs[0].tool.driver.name).toBe('Argus PR Review');
    });

    it('should include AI fix prompt in properties', () => {
      const sarif = SARIFFormatter.toSARIF([mockIssue], 'https://github.com/org/repo/pull/123');

      const result = sarif.runs[0].results[0];
      expect(result.properties).toHaveProperty('aiFixPrompt');
      expect(result.properties.aiFixPrompt).toContain('Please fix');
      expect(result.properties.aiFixPrompt).toContain('src/db/query.ts');
      expect(result.properties.aiFixPrompt).toContain('Line: 142');
    });

    it('should include rule violation context', () => {
      const sarif = SARIFFormatter.toSARIF([mockIssue], 'https://github.com/org/repo/pull/123');

      const result = sarif.runs[0].results[0];
      expect(result.properties).toHaveProperty('ruleViolated');
      expect(result.properties.ruleViolated).toContain('OWASP');
    });

    it('should include category-specific requirements in AI prompt', () => {
      const sarif = SARIFFormatter.toSARIF([mockIssue], 'https://github.com/org/repo/pull/123');

      const aiPrompt = sarif.runs[0].results[0].properties.aiFixPrompt;
      expect(aiPrompt).toContain('Requirements:');
      expect(aiPrompt).toContain('secure coding practices');
    });

    it('should include code snippet in AI prompt', () => {
      const sarif = SARIFFormatter.toSARIF([mockIssue], 'https://github.com/org/repo/pull/123');

      const aiPrompt = sarif.runs[0].results[0].properties.aiFixPrompt;
      expect(aiPrompt).toContain('Current code:');
      expect(aiPrompt).toContain(mockIssue.codeSnippet);
    });

    it('should include fix example in AI prompt', () => {
      const sarif = SARIFFormatter.toSARIF([mockIssue], 'https://github.com/org/repo/pull/123');

      const aiPrompt = sarif.runs[0].results[0].properties.aiFixPrompt;
      expect(aiPrompt).toContain('Example fix:');
      expect(aiPrompt).toContain(mockIssue.fixExample);
    });

    it('should map severity correctly', () => {
      const criticalSarif = SARIFFormatter.toSARIF(
        [{ ...mockIssue, severity: 'critical' }],
        'test-url'
      );
      expect(criticalSarif.runs[0].results[0].level).toBe('error');

      const warningSarif = SARIFFormatter.toSARIF(
        [{ ...mockIssue, severity: 'warning' }],
        'test-url'
      );
      expect(warningSarif.runs[0].results[0].level).toBe('warning');

      const infoSarif = SARIFFormatter.toSARIF([{ ...mockIssue, severity: 'info' }], 'test-url');
      expect(infoSarif.runs[0].results[0].level).toBe('note');
    });

    it('should include fixes array when suggestion exists', () => {
      const sarif = SARIFFormatter.toSARIF([mockIssue], 'https://github.com/org/repo/pull/123');

      const result = sarif.runs[0].results[0];
      expect(result.fixes).toBeDefined();
      expect(result.fixes).toHaveLength(1);
      expect(result.fixes[0].description.text).toContain('parameterized');
    });

    it('should handle multiple issues', () => {
      const issue2: Issue = {
        ...mockIssue,
        id: 'test-2',
        category: 'performance',
        title: 'Inefficient query',
      };

      const sarif = SARIFFormatter.toSARIF([mockIssue, issue2], 'test-url');

      expect(sarif.runs[0].results).toHaveLength(2);
      expect(sarif.runs[0].results[0].properties.category).toBe('security');
      expect(sarif.runs[0].results[1].properties.category).toBe('performance');
    });

    it('should generate unique rule IDs', () => {
      const issue2: Issue = { ...mockIssue, id: 'test-2', category: 'performance' };
      const sarif = SARIFFormatter.toSARIF([mockIssue, issue2], 'test-url');

      const ruleId1 = sarif.runs[0].results[0].ruleId;
      const ruleId2 = sarif.runs[0].results[1].ruleId;

      expect(ruleId1).not.toBe(ruleId2);
      expect(ruleId1).toMatch(/^SEC-C-\d{3}$/); // security critical
      expect(ruleId2).toMatch(/^PER-C-\d{3}$/); // performance critical
    });
  });

  describe('AI Fix Prompt Generation', () => {
    it('should generate different requirements for different categories', () => {
      const securityIssue: Issue = { ...mockIssue, category: 'security' };
      const performanceIssue: Issue = { ...mockIssue, category: 'performance' };
      const architectureIssue: Issue = { ...mockIssue, category: 'architecture' };

      const securitySarif = SARIFFormatter.toSARIF([securityIssue], 'test-url');
      const performanceSarif = SARIFFormatter.toSARIF([performanceIssue], 'test-url');
      const architectureSarif = SARIFFormatter.toSARIF([architectureIssue], 'test-url');

      const securityPrompt = securitySarif.runs[0].results[0].properties.aiFixPrompt;
      const performancePrompt = performanceSarif.runs[0].results[0].properties.aiFixPrompt;
      const architecturePrompt = architectureSarif.runs[0].results[0].properties.aiFixPrompt;

      expect(securityPrompt).toContain('OWASP');
      expect(performancePrompt.toLowerCase()).toContain('optimize');
      expect(architecturePrompt).toContain('SOLID');
    });

    it('should include all required sections', () => {
      const sarif = SARIFFormatter.toSARIF([mockIssue], 'test-url');
      const prompt = sarif.runs[0].results[0].properties.aiFixPrompt;

      expect(prompt).toContain('Please fix');
      expect(prompt).toContain('File:');
      expect(prompt).toContain('Line:');
      expect(prompt).toContain('Issue:');
      expect(prompt).toContain('Impact:');
      expect(prompt).toContain('Requirements:');
      expect(prompt).toContain('Suggested approach:');
      expect(prompt).toContain('Example fix:');
      expect(prompt).toContain('Please provide:');
    });
  });
});

/**
 * Manual Test Instructions
 * ========================
 *
 * 1. Test SARIF Output with AI Prompts:
 *    ```bash
 *    argus <PR_URL> --quick --output test.sarif
 *    # Open test.sarif and verify properties.aiFixPrompt exists
 *    ```
 *
 * 2. Test VSCode Extension Detection:
 *    ```bash
 *    argus vscode
 *    # Should show installation status of VSCode and extensions
 *    ```
 *
 * 3. Test Extension Installation:
 *    ```bash
 *    argus --install-vscode-ext
 *    # Should prompt to install SARIF Viewer and Argus extension
 *    ```
 *
 * 4. Test VSCode Opening:
 *    ```bash
 *    argus <PR_URL> --quick --open-vscode
 *    # Should open VSCode with SARIF file after analysis
 *    ```
 *
 * 5. Test First-Run Tutorial:
 *    ```bash
 *    rm ~/.argus/first-run-complete
 *    argus
 *    # Should show VSCode extension installation option in tutorial
 *    ```
 *
 * 6. Test Help Documentation:
 *    ```bash
 *    argus --help
 *    # Should show VSCode integration section
 *    ```
 */
