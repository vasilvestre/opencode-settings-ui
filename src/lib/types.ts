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
