/**
 * Type definitions for OpenCode settings UI
 */

import type { ConfigScope } from './config-api';

/**
 * Represents a boolean configuration option
 */
export interface BooleanOption {
  path: string;
  value: boolean;
  label: string;
}

/**
 * Configuration value types
 */
export type ConfigValue =
  | { type: 'Boolean'; value: boolean }
  | { type: 'String'; value: string }
  | { type: 'Number'; value: number }
  | { type: 'Array'; value: unknown[] }
  | { type: 'Object'; value: Record<string, unknown> }
  | { type: 'Null'; value: null };

/**
 * Represents a configuration option of any type
 */
export interface ConfigOption {
  path: string;
  type: ConfigValue['type'];
  value: ConfigValue['value'];
  label: string;
}

/**
 * Result of configuration validation
 */
export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

/**
 * Configuration context for tracking changes
 */
export interface ConfigContext {
  scope: ConfigScope;
  options: BooleanOption[];
  hasChanges: boolean;
}
