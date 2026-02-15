import * as fs from 'fs/promises';
import * as path from 'path';
import { homedir } from 'os';
import { FocusArea } from '../types';
import { ReviewRigor, RIGOR_CONFIGS } from './wizard';
import { ClaudeModel } from '../model-router';
import { AITool } from '../ai-invoker';

/**
 * Default wizard preferences that can be saved and reused
 */
export interface WizardDefaults {
  focusAreas: FocusArea[];
  rigor: ReviewRigor;
  aiTool?: AITool; // Optional - auto-select available tool if not set
  model?: ClaudeModel; // Optional - will use rigor's recommended model if not set
}

/**
 * Manages saved default wizard preferences
 */
export class Defaults {
  private static readonly CONFIG_DIR = path.join(homedir(), '.argus');
  private static readonly DEFAULTS_FILE = path.join(Defaults.CONFIG_DIR, 'defaults.json');

  /**
   * Save wizard defaults for future use
   */
  static async save(defaults: WizardDefaults): Promise<void> {
    try {
      // Ensure config directory exists
      await fs.mkdir(Defaults.CONFIG_DIR, { recursive: true });

      // Save defaults
      await fs.writeFile(
        Defaults.DEFAULTS_FILE,
        JSON.stringify(defaults, null, 2),
        'utf-8'
      );
    } catch (error) {
      // Fail silently - defaults are a convenience feature
      console.error('Failed to save defaults:', error);
    }
  }

  /**
   * Load saved wizard defaults
   */
  static async load(): Promise<WizardDefaults | null> {
    try {
      const content = await fs.readFile(Defaults.DEFAULTS_FILE, 'utf-8');
      const defaults = JSON.parse(content) as WizardDefaults;

      // Validate that the loaded defaults are still valid
      if (!Defaults.isValid(defaults)) {
        return null;
      }

      return defaults;
    } catch {
      // No defaults file or parse error
      return null;
    }
  }

  /**
   * Check if wizard defaults exist
   */
  static async exists(): Promise<boolean> {
    try {
      await fs.access(Defaults.DEFAULTS_FILE);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Clear saved defaults
   */
  static async clear(): Promise<void> {
    try {
      await fs.unlink(Defaults.DEFAULTS_FILE);
    } catch {
      // File doesn't exist or can't be deleted
    }
  }

  /**
   * Validate that defaults are properly formatted
   */
  private static isValid(defaults: any): boolean {
    if (!defaults || typeof defaults !== 'object') {
      return false;
    }

    // Check focus areas
    if (!Array.isArray(defaults.focusAreas) || defaults.focusAreas.length === 0) {
      return false;
    }

    const validFocusAreas: FocusArea[] = [
      'architecture',
      'security',
      'performance',
      'cross-module-impact',
      'technical-debt',
    ];

    for (const area of defaults.focusAreas) {
      if (!validFocusAreas.includes(area)) {
        return false;
      }
    }

    // Check rigor
    if (!defaults.rigor || !['quick', 'standard', 'thorough'].includes(defaults.rigor)) {
      return false;
    }

    // Model is optional, but if provided, should be valid
    if (defaults.model) {
      const validModels: ClaudeModel[] = [
        'claude-opus-4.5',
        'claude-sonnet-4.5',
        'claude-haiku-3.5',
      ];
      if (!validModels.includes(defaults.model)) {
        return false;
      }
    }

    // AI tool is optional, but if provided, should be valid
    if (defaults.aiTool && !['claude', 'codex'].includes(defaults.aiTool)) {
      return false;
    }

    return true;
  }

  /**
   * Get default model based on rigor level (if not explicitly set)
   */
  static getModel(defaults: WizardDefaults): ClaudeModel {
    return defaults.model || RIGOR_CONFIGS[defaults.rigor].recommendedModel;
  }

  /**
   * Get default AI tool (if explicitly configured)
   */
  static getAITool(defaults: WizardDefaults): AITool | undefined {
    return defaults.aiTool;
  }

  /**
   * Create defaults from wizard selections
   */
  static create(
    focusAreas: FocusArea[],
    rigor: ReviewRigor,
    model?: ClaudeModel,
    aiTool?: AITool
  ): WizardDefaults {
    return {
      focusAreas,
      rigor,
      aiTool,
      model,
    };
  }
}
