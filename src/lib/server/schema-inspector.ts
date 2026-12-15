import { isPlainObject } from "./merger";

export type ConfigValueType = "boolean" | "string" | "number" | "object" | "array" | "null";

export interface ValidationConstraints {
  required: boolean;
  enumValues?: string[];
  pattern?: string;
  minValue?: number;
  maxValue?: number;
  minLength?: number;
  maxLength?: number;
}

function defaultConstraints(): ValidationConstraints {
  return { required: false };
}

/** Inspects a JSON Schema and caches validation constraints and types per path. */
export class SchemaInspector {
  private constraintsCache = new Map<string, ValidationConstraints>();
  private typeCache = new Map<string, ConfigValueType>();
  private readonly rootSchema: unknown;

  constructor(schema: unknown) {
    this.rootSchema = schema;
    if (isPlainObject(schema) && isPlainObject(schema.properties)) {
      this.buildCaches(schema.properties, "");
    }
  }

  private buildCaches(properties: Record<string, unknown>, prefix: string): void {
    for (const [key, propSchema] of Object.entries(properties)) {
      const path = prefix ? `${prefix}.${key}` : key;
      const valueType = this.resolveValueType(propSchema);
      if (valueType) this.typeCache.set(path, valueType);
      this.constraintsCache.set(path, this.extractConstraints(propSchema));

      if (isPlainObject(propSchema) && isPlainObject(propSchema.properties)) {
        this.buildCaches(propSchema.properties, path);
      }
    }
  }

  private deref(node: unknown): unknown {
    let current = node;
    const seen = new Set<string>();
    while (isPlainObject(current) && typeof current.$ref === "string" && current.$ref.startsWith("#/$defs/")) {
      const name = current.$ref.slice("#/$defs/".length);
      if (seen.has(name)) break;
      seen.add(name);
      const defs = isPlainObject(this.rootSchema) && isPlainObject(this.rootSchema.$defs)
        ? this.rootSchema.$defs
        : undefined;
      const def = defs?.[name];
      if (def === undefined) break;
      current = def;
    }
    return current;
  }

  private collectTypes(node: unknown, out: ConfigValueType[]): void {
    const resolved = this.deref(node);
    if (!isPlainObject(resolved)) return;
    // Skip deprecated branches and the marker branch `{type: "boolean", enum: [false]}`
    // that means "accepted as false to disable" next to a richer type.
    if (resolved.deprecated === true) return;
    if (
      resolved.type === "boolean" &&
      Array.isArray(resolved.enum) &&
      resolved.enum.length === 1 &&
      resolved.enum[0] === false
    ) {
      return;
    }
    const name = SchemaInspector.typeName(resolved.type);
    if (name) {
      out.push(name);
      return;
    }
    if (Array.isArray(resolved.anyOf)) {
      for (const branch of resolved.anyOf) this.collectTypes(branch, out);
    }
  }

  private static typeName(type: unknown): ConfigValueType | undefined {
    if (typeof type !== "string") return undefined;
    switch (type) {
      case "boolean":
        return "boolean";
      case "string":
        return "string";
      case "number":
      case "integer":
        return "number";
      case "object":
        return "object";
      case "array":
        return "array";
      case "null":
        return "null";
      default:
        return undefined;
    }
  }

  private resolveValueType(propSchema: unknown): ConfigValueType | undefined {
    const types: ConfigValueType[] = [];
    this.collectTypes(propSchema, types);
    if (types.length === 0) return undefined;
    const nonNull = types.filter((t) => t !== "null");
    const pool = nonNull.length > 0 ? nonNull : types;
    // Prefer the type that a user can edit as a form widget. Strings win over
    // inline objects (model "provider/model" or {providerID, model}).
    for (const preferred of ["string", "object", "array", "boolean", "number"] as const) {
      if (pool.includes(preferred)) return preferred;
    }
    return pool[0];
  }

  private extractConstraints(propSchema: unknown): ValidationConstraints {
    const constraints = defaultConstraints();
    const visit = (node: unknown): void => {
      const resolved = this.deref(node);
      if (!isPlainObject(resolved) || resolved.deprecated === true) return;
      if (resolved.type === "boolean" && Array.isArray(resolved.enum) && resolved.enum.length === 1 && resolved.enum[0] === false) {
        return;
      }
      if (Array.isArray(resolved.enum) && !constraints.enumValues) {
        const enumValues = resolved.enum.filter((v): v is string => typeof v === "string");
        if (enumValues.length > 0) constraints.enumValues = enumValues;
      }
      if (typeof resolved.pattern === "string" && constraints.pattern === undefined) {
        constraints.pattern = resolved.pattern;
      }
      if (typeof resolved.minimum === "number" && constraints.minValue === undefined) {
        constraints.minValue = resolved.minimum;
      }
      if (typeof resolved.maximum === "number" && constraints.maxValue === undefined) {
        constraints.maxValue = resolved.maximum;
      }
      if (typeof resolved.minLength === "number" && constraints.minLength === undefined) {
        constraints.minLength = resolved.minLength;
      }
      if (typeof resolved.maxLength === "number" && constraints.maxLength === undefined) {
        constraints.maxLength = resolved.maxLength;
      }
      if (typeof resolved.minItems === "number" && constraints.minLength === undefined) {
        constraints.minLength = resolved.minItems;
      }
      if (typeof resolved.maxItems === "number" && constraints.maxLength === undefined) {
        constraints.maxLength = resolved.maxItems;
      }
      if (Array.isArray(resolved.anyOf)) {
        for (const branch of resolved.anyOf) visit(branch);
      }
    };
    visit(propSchema);
    return constraints;
  }

  getConstraints(path: string): ValidationConstraints {
    return this.constraintsCache.get(path) ?? defaultConstraints();
  }

  getValueType(path: string): ConfigValueType | undefined {
    return this.typeCache.get(path);
  }

  getDescription(schema: unknown, path: string): string {
    let current: unknown = schema;
    for (const part of path.split(".")) {
      if (!isPlainObject(current) || !isPlainObject(current.properties)) return "";
      current = current.properties[part];
      if (current === undefined) return "";
    }
    if (isPlainObject(current) && typeof current.description === "string") {
      return current.description;
    }
    return "";
  }
}
