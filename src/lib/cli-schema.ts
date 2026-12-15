import cliSchemaJson from '$lib/schemas/cli.json';

export interface JsonSchema {
  type?: string | string[];
  properties?: Record<string, JsonSchema>;
  additionalProperties?: boolean | JsonSchema;
  items?: JsonSchema;
  anyOf?: JsonSchema[];
  $ref?: string;
  enum?: unknown[];
  description?: string;
  required?: string[];
  minimum?: number;
  maximum?: number;
}

const defs = (cliSchemaJson as { $defs?: Record<string, JsonSchema> }).$defs ?? {};

export const cliRootSchemas = (cliSchemaJson as { properties: Record<string, JsonSchema> }).properties;

export function deref(schema: JsonSchema): JsonSchema {
  let current = schema;
  const seen = new Set<string>();
  while (current.$ref && current.$ref.startsWith('#/$defs/')) {
    const name = current.$ref.slice('#/$defs/'.length);
    if (seen.has(name)) break;
    seen.add(name);
    const def = defs[name];
    if (!def) break;
    current = def;
  }
  return current;
}

/** Non-null branches of a (possibly nullable/anyOf) schema node. */
export function branches(schema: JsonSchema): JsonSchema[] {
  const node = deref(schema);
  if (Array.isArray(node.anyOf)) {
    const out: JsonSchema[] = [];
    for (const branch of node.anyOf) {
      const resolved = deref(branch);
      if (resolved.type === 'null') continue;
      if (Array.isArray(resolved.anyOf)) out.push(...branches(resolved));
      else out.push(resolved);
    }
    return out;
  }
  if (node.type === 'null') return [];
  return [node];
}

export function schemaType(node: JsonSchema): string {
  if (typeof node.type === 'string') return node.type;
  if (Array.isArray(node.type)) return node.type.find((t) => t !== 'null') ?? 'string';
  if (node.properties || node.additionalProperties) return 'object';
  if (node.items) return 'array';
  if (node.enum && node.enum.length > 0) return typeof node.enum[0];
  return 'string';
}

export function branchLabel(node: JsonSchema): string {
  const type = schemaType(node);
  if (type === 'object') {
    const keys = Object.keys(node.properties ?? {});
    if (keys.length > 0) return `object (${keys.slice(0, 4).join(', ')}${keys.length > 4 ? ', ...' : ''})`;
    return 'object';
  }
  if (type === 'array') return 'array';
  if (Array.isArray(node.enum) && node.enum.length > 0) {
    return `${type} (${node.enum.map((v) => JSON.stringify(v)).join(' | ')})`;
  }
  return type;
}

export function defaultValueFor(node: JsonSchema): unknown {
  const resolved = deref(node);
  const type = schemaType(resolved);
  if (Array.isArray(resolved.enum) && resolved.enum.length > 0) return resolved.enum[0];
  if (type === 'boolean') return false;
  if (type === 'number' || type === 'integer') return resolved.minimum ?? 0;
  if (type === 'array') return [];
  if (type === 'object') return {};
  return '';
}

export function valueMatchesBranch(value: unknown, node: JsonSchema): boolean {
  const type = schemaType(node);
  if (value === null || value === undefined) return false;
  if (type === 'array') return Array.isArray(value);
  if (type === 'object') return typeof value === 'object' && !Array.isArray(value);
  if (type === 'boolean') return typeof value === 'boolean';
  if (type === 'number' || type === 'integer') return typeof value === 'number';
  if (type === 'string') return typeof value === 'string';
  return false;
}
