import { invoke } from '@tauri-apps/api/core';

/**
 * JSON Schema structure for OpenCode configuration
 */
export interface ConfigSchema {
  $schema: string;
  ref: string;
  type: string;
  properties: Record<string, SchemaProperty>;
  additionalProperties: boolean;
  allowComments?: boolean;
  allowTrailingCommas?: boolean;
}

/**
 * Schema property definition
 */
export interface SchemaProperty {
  description?: string;
  type?: string | string[];
  ref?: string;
  properties?: Record<string, SchemaProperty>;
  items?: SchemaProperty;
  enum?: string[];
  default?: any;
  examples?: any[];
  pattern?: string;
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  exclusiveMaximum?: number;
  required?: string[];
  additionalProperties?: boolean | SchemaProperty;
  anyOf?: SchemaProperty[];
  propertyNames?: SchemaProperty;
  const?: any;
}

/**
 * Get the OpenCode configuration schema
 * 
 * Returns the cached schema immediately (instant), which may be:
 * - A recently updated schema from opencode.ai
 * - A cached schema from a previous update
 * - The bundled schema from build time (always available offline)
 * 
 * @returns The configuration schema
 */
export async function getConfigSchema(): Promise<ConfigSchema> {
  return await invoke('get_config_schema');
}

/**
 * Trigger a background update of the configuration schema
 * 
 * This fetches the latest schema from opencode.ai asynchronously.
 * The update happens in the background and does not block.
 * Future calls to getConfigSchema() will return the updated schema.
 * 
 * If the update fails (network error, etc.), the current schema remains unchanged.
 * 
 * @returns Promise that resolves when the update is triggered (not when it completes)
 */
export async function updateConfigSchema(): Promise<void> {
  await invoke('update_config_schema');
}

/**
 * Get the description for a specific configuration property
 * 
 * @param schema The configuration schema
 * @param path Property path (e.g., "theme", "agent.build.model")
 * @returns The description or undefined if not found
 */
export function getPropertyDescription(schema: ConfigSchema, path: string): string | undefined {
  const parts = path.split('.');
  let current: SchemaProperty | undefined = { properties: schema.properties } as SchemaProperty;

  for (const part of parts) {
    if (!current?.properties) return undefined;
    current = current.properties[part];
    if (!current) return undefined;
  }

  return current.description;
}

/**
 * Get the type for a specific configuration property
 * 
 * @param schema The configuration schema
 * @param path Property path (e.g., "theme", "agent.build.model")
 * @returns The type(s) or undefined if not found
 */
export function getPropertyType(schema: ConfigSchema, path: string): string | string[] | undefined {
  const parts = path.split('.');
  let current: SchemaProperty | undefined = { properties: schema.properties } as SchemaProperty;

  for (const part of parts) {
    if (!current?.properties) return undefined;
    current = current.properties[part];
    if (!current) return undefined;
  }

  return current.type;
}

/**
 * Get the default value for a specific configuration property
 * 
 * @param schema The configuration schema
 * @param path Property path (e.g., "theme", "keybinds.leader")
 * @returns The default value or undefined if not specified
 */
export function getPropertyDefault(schema: ConfigSchema, path: string): any {
  const parts = path.split('.');
  let current: SchemaProperty | undefined = { properties: schema.properties } as SchemaProperty;

  for (const part of parts) {
    if (!current?.properties) return undefined;
    current = current.properties[part];
    if (!current) return undefined;
  }

  return current.default;
}

/**
 * Get enum values for a specific configuration property (if it's an enum)
 * 
 * @param schema The configuration schema
 * @param path Property path (e.g., "share", "permission.edit")
 * @returns Array of enum values or undefined if not an enum
 */
export function getPropertyEnum(schema: ConfigSchema, path: string): string[] | undefined {
  const parts = path.split('.');
  let current: SchemaProperty | undefined = { properties: schema.properties } as SchemaProperty;

  for (const part of parts) {
    if (!current?.properties) return undefined;
    current = current.properties[part];
    if (!current) return undefined;
  }

  return current.enum;
}
