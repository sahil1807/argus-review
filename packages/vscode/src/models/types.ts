/**
 * Core types for Argus PR Review extension
 */

export interface ArgusIssue {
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

/**
 * SARIF (Static Analysis Results Interchange Format) types
 * Subset of the full SARIF specification relevant to our use case
 */

export interface SarifLog {
  version: string;
  $schema?: string;
  runs: SarifRun[];
}

export interface SarifRun {
  tool: SarifTool;
  results: SarifResult[];
  artifacts?: SarifArtifact[];
}

export interface SarifTool {
  driver: SarifToolComponent;
}

export interface SarifToolComponent {
  name: string;
  version?: string;
  informationUri?: string;
  rules?: SarifRule[];
}

export interface SarifRule {
  id: string;
  name?: string;
  shortDescription?: SarifMessage;
  fullDescription?: SarifMessage;
  help?: SarifMessage;
  defaultConfiguration?: {
    level?: string;
  };
  properties?: Record<string, unknown>;
}

export interface SarifResult {
  ruleId: string;
  ruleIndex?: number;
  message: SarifMessage;
  level?: 'error' | 'warning' | 'note' | 'none';
  locations?: SarifLocation[];
  fixes?: SarifFix[];
  properties?: {
    suggestion?: string;
    aiPrompt?: string;
    [key: string]: unknown;
  };
}

export interface SarifMessage {
  text: string;
  markdown?: string;
}

export interface SarifLocation {
  physicalLocation?: SarifPhysicalLocation;
  message?: SarifMessage;
}

export interface SarifPhysicalLocation {
  artifactLocation: SarifArtifactLocation;
  region?: SarifRegion;
  contextRegion?: SarifRegion;
}

export interface SarifArtifactLocation {
  uri: string;
  uriBaseId?: string;
  index?: number;
}

export interface SarifRegion {
  startLine: number;
  startColumn?: number;
  endLine?: number;
  endColumn?: number;
  snippet?: SarifArtifactContent;
}

export interface SarifArtifactContent {
  text?: string;
  rendered?: SarifMessage;
}

export interface SarifFix {
  description: SarifMessage;
  artifactChanges: SarifArtifactChange[];
}

export interface SarifArtifactChange {
  artifactLocation: SarifArtifactLocation;
  replacements: SarifReplacement[];
}

export interface SarifReplacement {
  deletedRegion: SarifRegion;
  insertedContent?: SarifArtifactContent;
}

export interface SarifArtifact {
  location?: SarifArtifactLocation;
  sourceLanguage?: string;
  contents?: SarifArtifactContent;
}

/**
 * Issue severity levels
 */
export type IssueSeverity = 'critical' | 'warning' | 'info';

/**
 * Tree item types for the issue explorer
 */
export type TreeItemType = 'category' | 'issue';
