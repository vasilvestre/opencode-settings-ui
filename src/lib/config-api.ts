import { invoke } from '@tauri-apps/api/core';
import type { BooleanOption, ConfigOption, ValidationResult } from './types';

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
 * Configuration API for loading and saving OpenCode config files
 */
export class ConfigAPI {
  /**
   * Load and merge all configuration sources
   * Returns the final merged configuration
   */
  static async loadMergedConfig(): Promise<Record<string, unknown>> {
    return invoke<Record<string, unknown>>('load_merged_config');
  }

  /**
   * Load configuration from a specific scope (without merging)
   * Returns null if the config file doesn't exist
   */
  static async loadScope(scope: ConfigScope): Promise<Record<string, unknown> | null> {
    return invoke<Record<string, unknown> | null>('load_config_scope', { scope });
  }

  /**
   * Save configuration to a specific scope
   */
  static async saveScope(scope: ConfigScope, config: Record<string, unknown>): Promise<void> {
    return invoke<void>('save_config_scope', { scope, config });
  }

  /**
   * Get all configuration sources with their metadata
   * Useful for displaying which values come from which config
   */
  static async getSources(): Promise<ConfigSource[]> {
    return invoke<ConfigSource[]>('get_config_sources');
  }

  /**
   * Get the file path for a specific config scope
   */
  static async getPath(scope: ConfigScope): Promise<string> {
    return invoke<string>('get_config_path', { scope });
  }

  /**
   * Check if a config file exists for a given scope
   */
  static async exists(scope: ConfigScope): Promise<boolean> {
    return invoke<boolean>('config_scope_exists', { scope });
  }

  /**
   * Get all boolean options from the merged configuration
   */
  static async getBooleanOptions(): Promise<BooleanOption[]> {
    return invoke<BooleanOption[]>('get_boolean_options');
  }

  /**
   * Get all configuration options (all types) from the merged configuration
   */
  static async getAllOptions(): Promise<ConfigOption[]> {
    return invoke<ConfigOption[]>('get_all_options');
  }

  /**
   * Get all configuration options from a specific scope
   */
  static async getOptionsFromScope(scope: ConfigScope): Promise<ConfigOption[]> {
    return invoke<ConfigOption[]>('get_options_from_scope', { scope });
  }

  /**
   * Toggle a boolean option in the configuration
   */
  static async toggleOption(
    scope: ConfigScope,
    path: string,
    currentValue: boolean
  ): Promise<void> {
    return invoke<void>('toggle_option', { scope, path, currentValue });
  }

  /**
   * Update a single option value in the configuration
   */
  static async updateOption(
    scope: ConfigScope,
    path: string,
    value: unknown
  ): Promise<void> {
    return invoke<void>('update_option', { scope, path, value });
  }

  /**
   * Get validation constraints for a specific option path
   */
  static async getValidationConstraints(path: string): Promise<import('./types').ValidationConstraints> {
    return invoke<import('./types').ValidationConstraints>('get_validation_constraints', { path });
  }

  /**
   * Validate a single option value against its constraints
   */
  static async validateOptionValue(path: string, value: unknown): Promise<ValidationResult> {
    return invoke<ValidationResult>('validate_option_value', { path, value });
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
    return invoke<void>('add_array_item', { scope, arrayPath, item, position: position ?? null });
  }

  /**
   * Remove an item from an array by index
   */
  static async removeArrayItem(
    scope: ConfigScope,
    arrayPath: string,
    index: number
  ): Promise<void> {
    return invoke<void>('remove_array_item', { scope, arrayPath, index });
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
    return invoke<void>('reorder_array_item', { scope, arrayPath, fromIndex, toIndex });
  }

  /**
   * Validate configuration against schema
   */
  static async validateConfiguration(config: Record<string, unknown>): Promise<ValidationResult> {
    return invoke<ValidationResult>('validate_configuration', { config });
  }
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
