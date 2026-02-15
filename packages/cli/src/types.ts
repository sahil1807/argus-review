export interface ReviewConfig {
  apiKey?: string;
  model?: string;
  outputDir?: string;
  focusAreas?: FocusArea[];
  customRules?: string[];
  excludePatterns?: string[];
}

export type FocusArea =
  | 'architecture'
  | 'security'
  | 'performance'
  | 'cross-module-impact'
  | 'technical-debt';

export interface GitContext {
  branch: string;
  baseBranch: string;
  diff: string;
  changedFiles: FileChange[];
  commitMessages: string[];
  stats: {
    filesChanged: number;
    additions: number;
    deletions: number;
  };
}

export interface FileChange {
  path: string;
  status: 'added' | 'modified' | 'deleted' | 'renamed';
  additions: number;
  deletions: number;
  content?: string;
}

export interface ReviewResult {
  timestamp: Date;
  context: GitContext;
  summary: ReviewSummary;
  issues: Issue[];
  recommendations: string[];
  metadata: {
    model: string;
    tokensUsed?: number;
    duration: number;
  };
}

export interface ReviewSummary {
  overall: 'critical' | 'warning' | 'good' | 'excellent';
  criticalCount: number;
  warningCount: number;
  passedCount: number;
  highlights: string[];
}

export interface Issue {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  category: FocusArea;
  title: string;
  description: string;
  location: {
    file: string;
    line?: number;
    endLine?: number;
  };
  impact: string;
  suggestion?: string;
  codeSnippet?: string;
  // Enhanced actionable fields
  prComment?: string;       // Ready-to-post GitHub PR comment
  llmFixPrompt?: string;    // Prompt to generate fix with LLM
  fixExample?: string;      // Example code showing the fix
}

export interface OutputOptions {
  terminal: boolean;
  file: boolean;
  verbose: boolean;
}

// Schema validation types
export interface SchemaValidation {
  hasUniqueConstraints: boolean;
  hasIndexes: boolean;
  hasFinancialYearScoping: boolean;
  hasAuditFields: boolean;
  hasSoftDeleteField: boolean;
  missingConstraints: string[];
  missingIndexes: string[];
  missingFields: string[];
}

// ADR gap detection
export interface ADRGap {
  missingADRTitle: string;
  reason: string;
  priority: 'must-have' | 'should-have' | 'nice-to-have';
  suggestedContent: string;
}

export interface EnhancedReviewResult extends ReviewResult {
  schemaValidation?: SchemaValidation;
  missingADRs?: ADRGap[];
}

// ========================================
// UX Enhancement Types
// ========================================

// Review mode selection
export type ReviewMode = 'dashboard' | 'sequential';

// Severity filter for focusing on specific issue types
export type SeverityLevel = 'critical' | 'warning' | 'info';

export interface SeverityFilter {
  minSeverity: SeverityLevel;
  label: string;
}

export const SEVERITY_FILTERS: Record<string, SeverityFilter> = {
  critical: { minSeverity: 'critical', label: 'Critical only (P0 blockers)' },
  warning: { minSeverity: 'warning', label: 'Critical + Warnings (actionable)' },
  all: { minSeverity: 'info', label: 'All issues' },
};

// Posting mode options
export type PostingMode =
  | 'summary-only'      // Single PR comment with summary
  | 'comments-only'     // Individual line comments (current behavior)
  | 'both'              // Summary + line comments
  | 'request-changes'   // Submit review requesting changes
  | 'approve';          // Submit review approving PR

// Code context for displaying code around issues
export interface CodeContextLine {
  number: number;
  content: string;
  isTarget: boolean;       // Is this the issue line?
  type: 'context' | 'addition' | 'deletion';
}

export interface CodeContext {
  file: string;
  startLine: number;
  endLine: number;
  lines: CodeContextLine[];
}

// Dashboard state for multi-select view
export interface DashboardState {
  issues: Issue[];
  selectedIndices: Set<number>;
  approvedIndices: Set<number>;
  skippedIndices: Set<number>;
  rejectedIndices: Set<number>;
  currentIndex: number;
  filter: SeverityFilter;
}

// Approved comment for posting
export interface ApprovedComment {
  issue: Issue;
  comment: string;
  file: string;
  line: number;
  edited: boolean;
}

// Review summary content for posting
export interface ReviewSummaryContent {
  prNumber: number;
  prTitle: string;
  overall: 'critical' | 'warning' | 'good' | 'excellent';
  criticalCount: number;
  warningCount: number;
  infoCount: number;
  criticalIssues: Array<{ title: string; file: string; line?: number }>;
  warnings: Array<{ title: string; file: string; line?: number }>;
  recommendations: string[];
}

// ========================================
// Wizard Types
// ========================================

// Review rigor levels
export type ReviewRigor = 'quick' | 'standard' | 'thorough';

// PR type detection
export type PRType = 'schema' | 'spec' | 'code' | 'mixed';

// Session statistics for exit display
export interface SessionStats {
  startTime: number;
  prsReviewed: number;
  issuesFound: number;
}
