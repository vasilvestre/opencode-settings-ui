import type { BooleanOption, ConfigOption, ConfigValue, ValidationError, ValidationResult } from "$lib/types";
import { ConfigError } from "./error";
import {
  cliConfigPath,
  getScopePath,
  loadAllSources,
  loadScope as loaderLoadScope,
  parseScope,
  saveScope as loaderSaveScope,
  scopeExists as loaderScopeExists,
  type AnyScope,
  type ConfigScope,
  type ConfigSource,
} from "./loader";
import { deepMerge, isPlainObject } from "./merger";
import { resolveVariables } from "./resolver";
import { getSchema, type ConfigSchema } from "./schema";
import { SchemaInspector, type ConfigValueType, type ValidationConstraints } from "./schema-inspector";

export type { ConfigSource, ConfigScope, AnyScope } from "./loader";
export type { ValidationConstraints, ConfigValueType } from "./schema-inspector";
export type { ValidationError, ValidationResult } from "$lib/types";

function valueTypeOf(value: unknown): ConfigValueType {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  switch (typeof value) {
    case "boolean":
      return "boolean";
    case "string":
      return "string";
    case "number":
      return "number";
    case "object":
      return "object";
    default:
      return "null";
  }
}

function asConfigValue(value: unknown): ConfigValue {
  return value as ConfigValue;
}

function capitalizeSegment(segment: string): string {
  return segment
    .replace(/[-_]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function pathToLabel(path: string): string {
  const parts = path.split(".");
  if (parts.length === 3 && parts[0] === "mcp" && (parts[2] === "enabled" || parts[2] === "disabled")) {
    return capitalizeSegment(parts[1]);
  }
  if (
    parts.length === 3 &&
    parts[0] === "formatter" &&
    (parts[2] === "enabled" || parts[2] === "disabled")
  ) {
    return capitalizeSegment(parts[1]);
  }
  return parts.map(capitalizeSegment).join(" > ");
}

function getValueAtPath(obj: unknown, path: string): unknown {
  const parts = path.split(".");
  if (parts.length === 0) return undefined;
  let current: unknown = obj;
  for (const part of parts) {
    if (!isPlainObject(current) || !Object.prototype.hasOwnProperty.call(current, part)) {
      return undefined;
    }
    current = current[part];
  }
  return current;
}

function setValueAtPath(target: Record<string, unknown>, path: string, value: unknown): void {
  const parts = path.split(".");
  if (parts.length === 0 || path === "") throw new ConfigError("Empty path");

  let current: Record<string, unknown> = target;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (i === parts.length - 1) {
      current[part] = value;
      return;
    }
    if (!Object.prototype.hasOwnProperty.call(current, part)) {
      current[part] = {};
    }
    const next = current[part];
    if (!isPlainObject(next)) {
      throw new ConfigError(`Path '${parts.slice(0, i + 1).join(".")}' is not an object`);
    }
    current = next;
  }
}

function validateValueAgainstConstraints(
  path: string,
  value: unknown,
  constraints: ValidationConstraints
): ValidationError[] {
  const errors: ValidationError[] = [];

  if (constraints.required && value === null) {
    errors.push({ fieldPath: path, message: `Field '${path}' is required`, errorType: "required" });
    return errors;
  }

  if (typeof value === "string") {
    if (constraints.enumValues && !constraints.enumValues.includes(value)) {
      errors.push({
        fieldPath: path,
        message: `Value must be one of: ${constraints.enumValues.join(", ")}`,
        errorType: "enum",
      });
    }
    if (constraints.pattern) {
      try {
        const regex = new RegExp(constraints.pattern);
        if (!regex.test(value)) {
          errors.push({
            fieldPath: path,
            message: `Value must match pattern: ${constraints.pattern}`,
            errorType: "pattern",
          });
        }
      } catch {
        // Invalid regex in schema: ignore, same as the Rust implementation.
      }
    }
    if (constraints.minLength !== undefined && value.length < constraints.minLength) {
      errors.push({
        fieldPath: path,
        message: `Minimum length is ${constraints.minLength}`,
        errorType: "range",
      });
    }
    if (constraints.maxLength !== undefined && value.length > constraints.maxLength) {
      errors.push({
        fieldPath: path,
        message: `Maximum length is ${constraints.maxLength}`,
        errorType: "range",
      });
    }
  }

  if (typeof value === "number") {
    if (constraints.minValue !== undefined && value < constraints.minValue) {
      errors.push({
        fieldPath: path,
        message: `Value must be at least ${constraints.minValue}`,
        errorType: "range",
      });
    }
    if (constraints.maxValue !== undefined && value > constraints.maxValue) {
      errors.push({
        fieldPath: path,
        message: `Value must be at most ${constraints.maxValue}`,
        errorType: "range",
      });
    }
  }

  if (Array.isArray(value)) {
    if (constraints.minLength !== undefined && value.length < constraints.minLength) {
      errors.push({
        fieldPath: path,
        message: `Array must have at least ${constraints.minLength} items`,
        errorType: "range",
      });
    }
    if (constraints.maxLength !== undefined && value.length > constraints.maxLength) {
      errors.push({
        fieldPath: path,
        message: `Array must have at most ${constraints.maxLength} items`,
        errorType: "range",
      });
    }
  }

  return errors;
}

function validateBooleanTypes(config: unknown, schema: ConfigSchema): ValidationError[] {
  const errors: ValidationError[] = [];
  if (!isPlainObject(config)) return errors;
  if (!isPlainObject(schema.properties)) return errors;

  for (const [key, propSchema] of Object.entries(schema.properties)) {
    if (!isPlainObject(propSchema) || propSchema.type !== "boolean") continue;
    if (!Object.prototype.hasOwnProperty.call(config, key)) continue;
    if (typeof config[key] !== "boolean") {
      errors.push({
        fieldPath: key,
        message: `Field '${key}' must be a boolean`,
        errorType: "type",
      });
    }
  }
  return errors;
}

function extractBooleanFields(value: unknown, prefix: string): BooleanOption[] {
  const options: BooleanOption[] = [];
  if (!isPlainObject(value)) return options;
  for (const [key, val] of Object.entries(value)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof val === "boolean") {
      options.push({ path, value: val, label: pathToLabel(path) });
    } else if (isPlainObject(val)) {
      options.push(...extractBooleanFields(val, path));
    }
  }
  return options;
}

function extractAllFieldsWithMetadata(
  value: unknown,
  prefix: string,
  inspector: SchemaInspector,
  schema: ConfigSchema
): ConfigOption[] {
  const options: ConfigOption[] = [];
  if (!isPlainObject(value)) return options;

  for (const [key, val] of Object.entries(value)) {
    const path = prefix ? `${prefix}.${key}` : key;
    const configValue = asConfigValue(val);
    const valueType = valueTypeOf(val);
    const validation = inspector.getConstraints(path);
    const description = inspector.getDescription(schema, path);

    options.push({
      path,
      label: pathToLabel(path),
      value: configValue,
      valueType,
      description,
      source: "global",
      validation,
      isSet: true,
    });

    if (isPlainObject(val)) {
      options.push(...extractAllFieldsWithMetadata(val, path, inspector, schema));
    }
  }

  return options;
}

function extractFieldsWithSchema(
  config: Record<string, unknown>,
  prefix: string,
  inspector: SchemaInspector,
  schema: ConfigSchema,
  scope: ConfigScope
): ConfigOption[] {
  const options: ConfigOption[] = [];

  if (isPlainObject(schema.properties)) {
    for (const [key, propSchema] of Object.entries(schema.properties)) {
      const path = prefix ? `${prefix}.${key}` : key;
      const configValueOpt = getValueAtPath(config, path);
      const isSet = configValueOpt !== undefined;
      const validation = inspector.getConstraints(path);
      const description = inspector.getDescription(schema, path);

      let configValue: ConfigValue;
      let valueType: ConfigValueType;
      if (isSet) {
        configValue = asConfigValue(configValueOpt);
        valueType = valueTypeOf(configValueOpt);
      } else {
        const schemaType = inspector.getValueType(path) ?? "null";
        valueType = schemaType;
        switch (schemaType) {
          case "boolean":
            configValue = false;
            break;
          case "string":
            configValue = "";
            break;
          case "number":
            configValue = 0;
            break;
          case "object":
            configValue = {};
            break;
          case "array":
            configValue = [];
            break;
          default:
            configValue = null;
        }
      }

      options.push({
        path,
        label: pathToLabel(path),
        value: configValue,
        valueType,
        description,
        source: scope,
        validation,
        isSet,
      });

      if (valueType === "object") {
        if (isSet && isPlainObject(configValueOpt)) {
          options.push(
            ...extractFieldsWithSchema(configValueOpt, path, inspector, propSchema as ConfigSchema, scope)
          );
        } else if (!isSet) {
          options.push(...extractFieldsWithSchema({}, path, inspector, propSchema as ConfigSchema, scope));
        }
      }
    }
  }

  if (isPlainObject(config)) {
    for (const [key, val] of Object.entries(config)) {
      const path = prefix ? `${prefix}.${key}` : key;
      const isSchemaProp =
        isPlainObject(schema.properties) && Object.prototype.hasOwnProperty.call(schema.properties, key);
      if (isSchemaProp) continue;

      const configValue = asConfigValue(val);
      const valueType = valueTypeOf(val);
      const validation = inspector.getConstraints(path);
      const description = inspector.getDescription(schema, path);

      options.push({
        path,
        label: pathToLabel(path),
        value: configValue,
        valueType,
        description,
        source: scope,
        validation,
        isSet: true,
      });

      if (isPlainObject(val)) {
        options.push(...extractFieldsWithSchema(val, path, inspector, schema, scope));
      }
    }
  }

  return options;
}

function currentScopeConfig(scope: AnyScope): Record<string, unknown> {
  return loaderLoadScope(scope) ?? {};
}

export function loadMergedConfig(): Record<string, unknown> {
  const sources = loadAllSources();
  const merged: Record<string, unknown> = {};
  for (const source of sources) {
    deepMerge(merged, source.content);
  }
  return resolveVariables(merged) as Record<string, unknown>;
}

export function loadConfigScope(scopeInput: unknown): Record<string, unknown> | null {
  return loaderLoadScope(parseScope(scopeInput));
}

export function saveConfigScope(scopeInput: unknown, config: unknown): void {
  loaderSaveScope(parseScope(scopeInput), config);
}

export function getConfigSources(): ConfigSource[] {
  return loadAllSources();
}

export function getConfigPath(scopeInput: unknown): string {
  return getScopePath(parseScope(scopeInput));
}

export function configScopeExists(scopeInput: unknown): boolean {
  return loaderScopeExists(parseScope(scopeInput));
}

export function getBooleanOptions(): BooleanOption[] {
  return extractBooleanFields(loadMergedConfig(), "");
}

export async function getAllOptions(): Promise<ConfigOption[]> {
  const merged = loadMergedConfig();
  const schema = await getSchema();
  const inspector = new SchemaInspector(schema);
  return extractAllFieldsWithMetadata(merged, "", inspector, schema);
}

export async function getOptionsFromScope(scopeInput: unknown): Promise<ConfigOption[]> {
  const parsed = parseScope(scopeInput);
  if (parsed === "cli") throw new ConfigError("Options are not available for scope 'cli'");
  const scope: ConfigScope = parsed;
  const config = currentScopeConfig(scope);
  const schema = await getSchema();
  const inspector = new SchemaInspector(schema);
  return extractFieldsWithSchema(config, "", inspector, schema, scope);
}

export function toggleOption(scopeInput: unknown, pathInput: unknown, currentValue: unknown): void {
  const scope = parseScope(scopeInput);
  if (typeof pathInput !== "string") throw new ConfigError("Invalid path");
  if (typeof currentValue !== "boolean") throw new ConfigError("Invalid current value");
  const config = currentScopeConfig(scope);
  setValueAtPath(config, pathInput, !currentValue);
  loaderSaveScope(scope, config);
}

export function updateOption(scopeInput: unknown, pathInput: unknown, value: unknown): void {
  const scope = parseScope(scopeInput);
  if (typeof pathInput !== "string") throw new ConfigError("Invalid path");
  const config = currentScopeConfig(scope);
  setValueAtPath(config, pathInput, value);
  loaderSaveScope(scope, config);
}

export async function getValidationConstraints(pathInput: unknown): Promise<ValidationConstraints> {
  if (typeof pathInput !== "string") throw new ConfigError("Invalid path");
  const schema = await getSchema();
  return new SchemaInspector(schema).getConstraints(pathInput);
}

export async function validateOptionValue(pathInput: unknown, value: unknown): Promise<ValidationResult> {
  if (typeof pathInput !== "string") throw new ConfigError("Invalid path");
  const schema = await getSchema();
  const constraints = new SchemaInspector(schema).getConstraints(pathInput);
  const errors = validateValueAgainstConstraints(pathInput, value, constraints);
  return { isValid: errors.length === 0, errors };
}

function loadArray(config: Record<string, unknown>, arrayPath: string): unknown[] {
  const currentValue = getValueAtPath(config, arrayPath);
  if (currentValue === undefined) throw new ConfigError(`Path '${arrayPath}' not found`);
  if (!Array.isArray(currentValue)) throw new ConfigError(`Path '${arrayPath}' is not an array`);
  return [...currentValue];
}

export function addArrayItem(
  scopeInput: unknown,
  arrayPathInput: unknown,
  item: unknown,
  position?: number | null
): void {
  const scope = parseScope(scopeInput);
  if (typeof arrayPathInput !== "string") throw new ConfigError("Invalid path");
  const config = currentScopeConfig(scope);
  const array = loadArray(config, arrayPathInput);

  if (position !== undefined && position !== null) {
    if (!Number.isInteger(position) || position < 0 || position > array.length) {
      throw new ConfigError(`Position ${position} out of bounds for array of length ${array.length}`);
    }
    array.splice(position, 0, item);
  } else {
    array.push(item);
  }

  setValueAtPath(config, arrayPathInput, array);
  loaderSaveScope(scope, config);
}

export function removeArrayItem(scopeInput: unknown, arrayPathInput: unknown, index: unknown): void {
  const scope = parseScope(scopeInput);
  if (typeof arrayPathInput !== "string") throw new ConfigError("Invalid path");
  const config = currentScopeConfig(scope);
  const array = loadArray(config, arrayPathInput);
  if (!Number.isInteger(index) || (index as number) < 0 || (index as number) >= array.length) {
    throw new ConfigError(`Index ${String(index)} out of bounds for array of length ${array.length}`);
  }
  array.splice(index as number, 1);
  setValueAtPath(config, arrayPathInput, array);
  loaderSaveScope(scope, config);
}

export function reorderArrayItem(
  scopeInput: unknown,
  arrayPathInput: unknown,
  fromIndex: unknown,
  toIndex: unknown
): void {
  const scope = parseScope(scopeInput);
  if (typeof arrayPathInput !== "string") throw new ConfigError("Invalid path");
  const config = currentScopeConfig(scope);
  const array = loadArray(config, arrayPathInput);
  if (
    !Number.isInteger(fromIndex) ||
    !Number.isInteger(toIndex) ||
    (fromIndex as number) < 0 ||
    (toIndex as number) < 0 ||
    (fromIndex as number) >= array.length ||
    (toIndex as number) >= array.length
  ) {
    throw new ConfigError(`Index out of bounds for array of length ${array.length}`);
  }
  const [item] = array.splice(fromIndex as number, 1);
  array.splice(toIndex as number, 0, item);
  setValueAtPath(config, arrayPathInput, array);
  loaderSaveScope(scope, config);
}

export async function validateConfiguration(config: unknown): Promise<ValidationResult> {
  const schema = await getSchema();
  const issues = validateBooleanTypes(config, schema);
  return { isValid: issues.length === 0, errors: issues };
}

export function loadCliConfig(): { path: string; content: Record<string, unknown> | null } {
  return { path: cliConfigPath(), content: loaderLoadScope("cli") };
}

export function saveCliConfig(content: unknown): void {
  loaderSaveScope("cli", content);
}
