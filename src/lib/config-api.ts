import type { BooleanOption, ConfigOption, Finding, Inventory, ValidationResult } from './types';

export type { InstructionEntry, PluginEntry, PluginHooks, ReferenceEntry, Inventory } from './types';

/**
 * Configuration scope indicating where a config file is located
 */
export type ConfigScope = 'global' | 'project' | 'custom';

/**
 * Configuration source with metadata
 */
export interface ConfigSource {
  scope: ConfigScope;
  path: string;
  content: Record<string, unknown>;
}

/**
 * Error thrown by config operations
 */
export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

async function readResponse<T>(response: Response): Promise<T> {
  const text = await response.text();
  let data: unknown = null;
  if (text.trim() !== '') {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!response.ok) {
    const message =
      typeof data === 'object' && data !== null && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed with status ${response.status}`;
    throw new ConfigError(message);
  }
  return data as T;
}

async function call<T>(op: string, body: unknown = {}): Promise<T> {
  const response = await fetch(`/api/config/${op}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return readResponse<T>(response);
}

/**
 * Configuration API for loading and saving OpenCode config files
 */
export class ConfigAPI {
  /**
   * Load and merge all configuration sources
   * Returns the final merged configuration
   */
  static async loadMergedConfig(): Promise<Record<string, unknown>> {
    return call<Record<string, unknown>>('load');
  }

  /**
   * Load configuration from a specific scope (without merging)
   * Returns null if the config file doesn't exist
   */
  static async loadScope(scope: ConfigScope): Promise<Record<string, unknown> | null> {
    return call<Record<string, unknown> | null>('load', { scope });
  }

  /**
   * Save configuration to a specific scope
   */
  static async saveScope(scope: ConfigScope, config: Record<string, unknown>): Promise<void> {
    await call<void>('save', { scope, config });
  }

  /**
   * Get all configuration sources with their metadata
   * Useful for displaying which values come from which config
   */
  static async getSources(): Promise<ConfigSource[]> {
    return call<ConfigSource[]>('sources');
  }

  /**
   * Get the file path for a specific config scope
   */
  static async getPath(scope: ConfigScope): Promise<string> {
    const result = await call<{ path: string }>('path', { scope });
    return result.path;
  }

  /**
   * Check if a config file exists for a given scope
   */
  static async exists(scope: ConfigScope): Promise<boolean> {
    const result = await call<{ exists: boolean }>('exists', { scope });
    return result.exists;
  }

  /**
   * Get all boolean options from the merged configuration
   */
  static async getBooleanOptions(): Promise<BooleanOption[]> {
    return call<BooleanOption[]>('boolean-options');
  }

  /**
   * Get all configuration options (all types) from the merged configuration
   */
  static async getAllOptions(): Promise<ConfigOption[]> {
    return call<ConfigOption[]>('options');
  }

  /**
   * Get all configuration options from a specific scope
   */
  static async getOptionsFromScope(scope: ConfigScope): Promise<ConfigOption[]> {
    return call<ConfigOption[]>('options', { scope });
  }

  /**
   * Toggle a boolean option in the configuration
   */
  static async toggleOption(
    scope: ConfigScope,
    path: string,
    currentValue: boolean
  ): Promise<void> {
    await call<void>('toggle', { scope, path, currentValue });
  }

  /**
   * Update a single option value in the configuration
   */
  static async updateOption(
    scope: ConfigScope,
    path: string,
    value: unknown
  ): Promise<void> {
    await call<void>('update', { scope, path, value });
  }

  /**
   * Get validation constraints for a specific option path
   */
  static async getValidationConstraints(path: string): Promise<import('./types').ValidationConstraints> {
    return call<import('./types').ValidationConstraints>('constraints', { path });
  }

  /**
   * Validate a single option value against its constraints
   */
  static async validateOptionValue(path: string, value: unknown): Promise<ValidationResult> {
    return call<ValidationResult>('validate-value', { path, value });
  }

  /**
   * Add an item to an array-type configuration option
   */
  static async addArrayItem(
    scope: ConfigScope,
    arrayPath: string,
    item: unknown,
    position?: number
  ): Promise<void> {
    await call<void>('add-array-item', { scope, arrayPath, item, position: position ?? null });
  }

  /**
   * Remove an item from an array by index
   */
  static async removeArrayItem(
    scope: ConfigScope,
    arrayPath: string,
    index: number
  ): Promise<void> {
    await call<void>('remove-array-item', { scope, arrayPath, index });
  }

  /**
   * Reorder an array item by moving it from one position to another
   */
  static async reorderArrayItem(
    scope: ConfigScope,
    arrayPath: string,
    fromIndex: number,
    toIndex: number
  ): Promise<void> {
    await call<void>('reorder-array-item', { scope, arrayPath, fromIndex, toIndex });
  }

  /**
   * Validate configuration against schema
   */
  static async validateConfiguration(config: Record<string, unknown>): Promise<ValidationResult> {
    return call<ValidationResult>('validate', { config });
  }
}

// Convenience functions for common operations
export const loadMergedConfig = () => ConfigAPI.loadMergedConfig();
export const loadGlobalConfig = () => ConfigAPI.loadScope('global');
export const loadProjectConfig = () => ConfigAPI.loadScope('project');
export const loadCustomConfig = () => ConfigAPI.loadScope('custom');
export const saveGlobalConfig = (config: Record<string, unknown>) => ConfigAPI.saveScope('global', config);
export const saveProjectConfig = (config: Record<string, unknown>) => ConfigAPI.saveScope('project', config);
export const getConfigSources = () => ConfigAPI.getSources();
export const getConfigPath = (scope: ConfigScope) => ConfigAPI.getPath(scope);
export const configExists = (scope: ConfigScope) => ConfigAPI.exists(scope);
export const getBooleanOptions = () => ConfigAPI.getBooleanOptions();
export const getAllOptions = () => ConfigAPI.getAllOptions();
export const getOptionsFromScope = (scope: ConfigScope) => ConfigAPI.getOptionsFromScope(scope);
export const toggleOption = (scope: ConfigScope, path: string, currentValue: boolean) =>
  ConfigAPI.toggleOption(scope, path, currentValue);
export const updateOption = (scope: ConfigScope, path: string, value: unknown) =>
  ConfigAPI.updateOption(scope, path, value);
export const getValidationConstraints = (path: string) =>
  ConfigAPI.getValidationConstraints(path);
export const validateOptionValue = (path: string, value: unknown) =>
  ConfigAPI.validateOptionValue(path, value);
export const addArrayItem = (scope: ConfigScope, arrayPath: string, item: unknown, position?: number) =>
  ConfigAPI.addArrayItem(scope, arrayPath, item, position);
export const removeArrayItem = (scope: ConfigScope, arrayPath: string, index: number) =>
  ConfigAPI.removeArrayItem(scope, arrayPath, index);
export const reorderArrayItem = (scope: ConfigScope, arrayPath: string, fromIndex: number, toIndex: number) =>
  ConfigAPI.reorderArrayItem(scope, arrayPath, fromIndex, toIndex);
export const validateConfiguration = (config: Record<string, unknown>) =>
  ConfigAPI.validateConfiguration(config);

export interface ChecksResult {
  findings: Finding[];
  configPath: string;
}

/**
 * Run deterministic checks on one configuration scope
 */
export interface PackageScanOptions {
  packages?: boolean;
}

export async function getChecks(scope: ConfigScope, options?: PackageScanOptions): Promise<ChecksResult> {
  const packages = options?.packages ? '&packages=1' : '';
  const response = await fetch(`/api/checks?scope=${encodeURIComponent(scope)}${packages}`);
  return readResponse<ChecksResult>(response);
}

/**
 * Load the prompt sources inventory for one configuration scope
 */
export async function getInventory(scope: ConfigScope, options?: PackageScanOptions): Promise<Inventory> {
  const packages = options?.packages ? '&packages=1' : '';
  const response = await fetch(`/api/inventory?scope=${encodeURIComponent(scope)}${packages}`);
  const result = await readResponse<{ inventory: Inventory }>(response);
  return result.inventory;
}

export interface AISuggestion {
  path: string;
  severity: 'error' | 'warning' | 'info';
  message: string;
  suggestion: string;
  source?: string;
}

export interface AnalyzeResult {
  suggestions: AISuggestion[];
  model: string;
  rawText: string;
}

/**
 * Ask the local OpenCode CLI to review one configuration scope.
 * Suggestions are display only and never applied automatically.
 */
export async function analyzeConfig(
  scope: ConfigScope,
  model?: string,
  options?: PackageScanOptions,
): Promise<AnalyzeResult> {
  const body: Record<string, unknown> = { scope, model: model ?? '' };
  if (options?.packages) body.packages = true;
  const response = await fetch('/api/analyze', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return readResponse<AnalyzeResult>(response);
}

export type FixOp =
  | { op: 'set'; path: string; value: unknown }
  | { op: 'delete'; path: string }
  | { op: 'move'; from: string; to: string };

export interface DiffLine {
  type: 'same' | 'add' | 'remove';
  line: string;
}

export interface FixProposal {
  ops: FixOp[];
  before: Record<string, unknown>;
  after: Record<string, unknown>;
  diff: DiffLine[];
  valid: boolean;
  errors: string[];
  message: string;
  model: string;
  rawText: string;
}

/**
 * Ask the local OpenCode CLI for path-based edits that fix checks findings.
 * The proposal is display only and is never written until applyFix is called.
 */
export async function proposeFix(scope: ConfigScope, model?: string, path?: string): Promise<FixProposal> {
  const body: Record<string, unknown> = { scope, model: model ?? '' };
  if (path !== undefined) body.path = path;
  const response = await fetch('/api/fix', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return readResponse<FixProposal>(response);
}

/**
 * Write a proposed configuration to one scope after server-side validation.
 */
export async function applyFix(scope: ConfigScope, config: Record<string, unknown>): Promise<{ ok: true }> {
  const response = await fetch('/api/fix/apply', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ scope, config }),
  });
  return readResponse<{ ok: true }>(response);
}

/**
 * List the model names known to the local OpenCode CLI.
 * Returns an empty list and an error message when the CLI is unavailable.
 */
export async function getModels(): Promise<{ models: string[]; error?: string }> {
  const response = await fetch('/api/models');
  return readResponse<{ models: string[]; error?: string }>(response);
}

/**
 * Load the CLI configuration from ~/.config/opencode/cli.json
 * Returns the resolved path and its content, or null if the file does not exist
 */
export async function loadCliConfig(): Promise<{ path: string; content: Record<string, unknown> | null }> {
  const response = await fetch('/api/cli');
  return readResponse<{ path: string; content: Record<string, unknown> | null }>(response);
}

/**
 * Save the CLI configuration to ~/.config/opencode/cli.json
 */
export async function saveCliConfig(content: Record<string, unknown>): Promise<void> {
  const response = await fetch('/api/cli', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ content }),
  });
  await readResponse<void>(response);
}
