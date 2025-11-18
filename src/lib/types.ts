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
 * Represents any JSON-compatible configuration value
 */
export type ConfigValue = 
  | boolean 
  | string 
  | number 
  | Record<string, unknown> 
  | unknown[] 
  | null;

/**
 * Configuration value type discriminator
 * Used to determine which UI component to render
 */
export type ConfigValueType = 
  | 'boolean' 
  | 'string' 
  | 'number' 
  | 'object' 
  | 'array' 
  | 'null';

/**
 * Represents a configuration option of any type
 */
export interface ConfigOption {
  path: string;
  label: string;
  value: ConfigValue;
  valueType: ConfigValueType;
  description: string;
  source: ConfigScope;
  validation: ValidationConstraints;
  isSet: boolean; // Whether this option is set in the config (false = available but not configured)
}

/**
 * Type-specific validation rules extracted from JSON Schema
 */
export interface ValidationConstraints {
  required: boolean;
  enumValues?: string[];     // For enum-constrained strings
  pattern?: string;          // Regex pattern for strings
  minValue?: number;         // Minimum for numbers
  maxValue?: number;         // Maximum for numbers
  minLength?: number;        // Minimum array/string length
  maxLength?: number;        // Maximum array/string length
}

/**
 * Type of validation error
 */
export type ValidationErrorType = 
  | 'required' 
  | 'pattern' 
  | 'range' 
  | 'type' 
  | 'enum';

/**
 * Details about a validation failure
 */
export interface ValidationError {
  fieldPath: string;         // e.g., "mcp.servers.myserver.command"
  message: string;           // User-friendly error message
  errorType: ValidationErrorType;
}

/**
 * Result of configuration validation
 */
export interface ValidationResult {
  isValid: boolean;
  errors: ValidationError[];
}

/**
 * Configuration for an MCP (Model Context Protocol) server
 */
export interface McpServerConfig {
  serverId: string;          // Unique identifier
  command: string;           // Executable path
  arguments: string[];       // Command arguments
  env: Record<string, string>; // Environment variables
  metadata?: Record<string, unknown>; // Server-specific config
}

/**
 * Configuration for code formatters
 */
export interface FormatterConfig {
  enabled: boolean;
  command?: string;
  arguments?: string[];
  extensions?: string[];
  customProperties?: Record<string, unknown>;
}

/**
 * Represents an item within an array-type configuration
 */
export interface ArrayItem {
  index: number;             // Position in array
  value: unknown;            // Item value (any JSON type)
  itemType: ConfigValueType; // Type of items in array
}

/**
 * Configuration context for tracking changes
 */
export interface ConfigContext {
  scope: ConfigScope;
  options: BooleanOption[];
  hasChanges: boolean;
}
