import { existsSync, realpathSync, statSync } from "node:fs";
import path from "node:path";
import type { Finding, PluginEntry } from "$lib/types";
import { getFieldReference } from "$lib/reference";
import type { ConfigScope } from "./loader";
import { isPlainObject } from "./merger";
import { getSchema } from "./schema";
import { buildInventory, isHttpUrl, isLocalShorthand, resolveFromDir } from "./inventory";

export type { Finding } from "$lib/types";

export interface CheckInput {
  config: Record<string, unknown>;
  configPath: string;
  scope?: ConfigScope | string;
  includePackages?: boolean;
}

function safeRealPath(p: string): string {
  try {
    return realpathSync(p);
  } catch {
    return p;
  }
}

function deref(node: unknown, root: unknown): unknown {
  let current = node;
  const seen = new Set<string>();
  while (isPlainObject(current) && typeof current.$ref === "string" && current.$ref.startsWith("#/$defs/")) {
    const name = current.$ref.slice("#/$defs/".length);
    if (seen.has(name)) break;
    seen.add(name);
    const defs = isPlainObject(root) && isPlainObject(root.$defs) ? root.$defs : undefined;
    const def = defs?.[name];
    if (def === undefined) break;
    current = def;
  }
  return current;
}

/** Resolve $ref and allOf into a flat list of schema nodes. */
function expandNode(node: unknown, root: unknown): Record<string, unknown>[] {
  const resolved = deref(node, root);
  if (!isPlainObject(resolved)) return [];
  if (Array.isArray(resolved.allOf)) {
    const rest: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(resolved)) {
      if (key !== "allOf") rest[key] = value;
    }
    const out: Record<string, unknown>[] = [rest];
    for (const branch of resolved.allOf) out.push(...expandNode(branch, root));
    return out;
  }
  return [resolved];
}

function isObjectSchema(node: Record<string, unknown>): boolean {
  return (
    node.type === "object" ||
    isPlainObject(node.properties) ||
    node.additionalProperties !== undefined ||
    Array.isArray(node.required)
  );
}

function requiredSatisfied(node: Record<string, unknown>, value: Record<string, unknown>): boolean {
  if (!Array.isArray(node.required)) return true;
  return node.required.every((key) => typeof key === "string" && key in value);
}

/**
 * Pick the object schema branches that apply to this value. When anyOf/oneOf
 * branches list a `required` key, only the satisfied branches are kept so a
 * reference with `path` is checked against the local shape, not the git shape.
 */
function selectObjectBranches(
  nodes: unknown[],
  value: Record<string, unknown>,
  root: unknown,
): Record<string, unknown>[] {
  const candidates: Record<string, unknown>[] = [];
  const addAlternatives = (alternatives: unknown[]): void => {
    for (const alternative of alternatives) {
      for (const branch of expandNode(alternative, root)) {
        if (isObjectSchema(branch)) candidates.push(branch);
      }
    }
  };
  for (const node of nodes) {
    for (const branch of expandNode(node, root)) {
      const alternatives = Array.isArray(branch.anyOf)
        ? branch.anyOf
        : Array.isArray(branch.oneOf)
          ? branch.oneOf
          : undefined;
      if (alternatives) addAlternatives(alternatives);
      else if (isObjectSchema(branch)) candidates.push(branch);
    }
  }
  if (candidates.length === 0) return [];
  const satisfied = candidates.filter((candidate) => requiredSatisfied(candidate, value));
  return satisfied.length > 0 ? satisfied : candidates;
}

function arrayItemSchemas(nodes: unknown[], root: unknown): unknown[] {
  const out: unknown[] = [];
  for (const node of nodes) {
    for (const branch of expandNode(node, root)) {
      const alternatives = Array.isArray(branch.anyOf)
        ? branch.anyOf
        : Array.isArray(branch.oneOf)
          ? branch.oneOf
          : undefined;
      if (alternatives) {
        out.push(...arrayItemSchemas(alternatives, root));
      } else if (branch.type === "array" && branch.items !== undefined) {
        out.push(branch.items);
      }
    }
  }
  return out;
}

function walkObject(
  value: Record<string, unknown>,
  nodes: unknown[],
  prefix: string,
  root: unknown,
  findings: Finding[],
  deprecatedPaths: Set<string>,
): void {
  const branches = nodes.flatMap((node) => expandNode(node, root));
  if (branches.length === 0) return;

  const declared = new Map<string, unknown[]>();
  const additional: unknown[] = [];
  let everyBranchDisallowsExtra = true;

  for (const branch of branches) {
    if (isPlainObject(branch.properties)) {
      for (const [key, schema] of Object.entries(branch.properties)) {
        const list = declared.get(key) ?? [];
        list.push(schema);
        declared.set(key, list);
      }
    }
    const extra = branch.additionalProperties;
    if (extra !== false) {
      everyBranchDisallowsExtra = false;
      if (isPlainObject(extra)) additional.push(extra);
    }
  }

  for (const [key, child] of Object.entries(value)) {
    const childPath = prefix ? `${prefix}.${key}` : key;
    const deprecated = deprecatedPaths.has(childPath);
    const knownSchemas = declared.get(key);
    if (knownSchemas) {
      if (!deprecated) walkValue(child, knownSchemas, childPath, root, findings, deprecatedPaths);
    } else if (additional.length > 0) {
      if (!deprecated) walkValue(child, additional, childPath, root, findings, deprecatedPaths);
    } else if (everyBranchDisallowsExtra) {
      findings.push({
        severity: "warning",
        path: childPath,
        code: "unknown-key",
        message: `The key '${key}' is not recognised at this path.`,
      });
    }
  }
}

function walkValue(
  value: unknown,
  nodes: unknown[],
  prefix: string,
  root: unknown,
  findings: Finding[],
  deprecatedPaths: Set<string>,
): void {
  if (isPlainObject(value)) {
    const objectBranches = selectObjectBranches(nodes, value, root);
    if (objectBranches.length > 0) walkObject(value, objectBranches, prefix, root, findings, deprecatedPaths);
    return;
  }
  if (Array.isArray(value)) {
    const itemSchemas = arrayItemSchemas(nodes, root);
    if (itemSchemas.length === 0) return;
    value.forEach((item, index) => {
      if (isPlainObject(item)) walkValue(item, itemSchemas, `${prefix}[${index}]`, root, findings, deprecatedPaths);
    });
  }
}

function checkUnknownKeys(
  config: Record<string, unknown>,
  schema: unknown,
  findings: Finding[],
  deprecatedPaths: Set<string>,
): void {
  walkValue(config, [schema], "", schema, findings, deprecatedPaths);
}

function checkDeprecated(
  value: Record<string, unknown>,
  findings: Finding[],
  deprecatedPaths: Set<string>,
  prefix = "",
): void {
  for (const [key, nested] of Object.entries(value)) {
    const fieldPath = prefix ? `${prefix}.${key}` : key;
    if (getFieldReference("config", fieldPath)?.deprecated === true) {
      deprecatedPaths.add(fieldPath);
      findings.push({
        severity: "warning",
        path: fieldPath,
        code: "deprecated-key",
        message: `The key '${fieldPath}' is deprecated.`,
      });
      continue;
    }
    if (isPlainObject(nested)) checkDeprecated(nested, findings, deprecatedPaths, fieldPath);
  }
}

function checkSchemaKey(config: Record<string, unknown>, findings: Finding[]): void {
  const schemaValue = config.$schema;
  if (typeof schemaValue !== "string" || schemaValue.trim() === "") {
    findings.push({
      severity: "info",
      path: "$schema",
      code: "missing-schema",
      message: "The config has no $schema key, so editors cannot validate it.",
    });
  }
}

function checkLocalPath(
  target: string,
  configDir: string,
  fieldPath: string,
  findings: Finding[],
): void {
  const resolved = resolveFromDir(target, configDir);
  if (!existsSync(resolved)) {
    findings.push({
      severity: "warning",
      path: fieldPath,
      code: "reference-local-missing",
      message: `The local reference directory '${resolved}' does not exist.`,
    });
  }
}

function checkMissingDescription(
  description: unknown,
  fieldPath: string,
  findings: Finding[],
): void {
  if (typeof description !== "string" || description.trim() === "") {
    findings.push({
      severity: "info",
      path: fieldPath,
      code: "reference-description-missing",
      message: "This local reference has no description, so agents will not be advertised it.",
    });
  }
}

function checkReferences(
  config: Record<string, unknown>,
  configDir: string,
  findings: Finding[],
): void {
  const references = config.references;
  if (!isPlainObject(references)) return;

  for (const [alias, raw] of Object.entries(references)) {
    const basePath = `references.${alias}`;
    if (typeof raw === "string") {
      if (isLocalShorthand(raw)) {
        checkLocalPath(raw, configDir, basePath, findings);
        checkMissingDescription(undefined, basePath, findings);
      } else {
        findings.push({
          severity: "warning",
          path: basePath,
          code: "reference-shorthand-git",
          message: "This string shorthand is not a local path, so OpenCode treats it as a Git repository.",
        });
      }
      continue;
    }
    if (!isPlainObject(raw)) continue;

    const localPath = typeof raw.path === "string" ? raw.path.trim() : "";
    if (localPath !== "") {
      checkLocalPath(localPath, configDir, `${basePath}.path`, findings);
      checkMissingDescription(raw.description, `${basePath}.description`, findings);
      continue;
    }

    const repository = typeof raw.repository === "string" ? raw.repository.trim() : "";
    if (repository === "") {
      findings.push({
        severity: "error",
        path: `${basePath}.repository`,
        code: "reference-repository-missing",
        message: "This Git reference has no repository.",
      });
    }
  }
}

function checkInstructions(
  config: Record<string, unknown>,
  configDir: string,
  findings: Finding[],
): void {
  const instructions = config.instructions;
  if (!Array.isArray(instructions)) return;

  instructions.forEach((entry, index) => {
    if (typeof entry !== "string" || isHttpUrl(entry)) return;
    const target = resolveFromDir(entry, configDir);
    // shortcut: only the `*` wildcard is handled, by checking that its base directory exists
    const wildcard = target.indexOf("*");
    let exists: boolean;
    if (wildcard === -1) {
      exists = existsSync(target);
    } else {
      const prefix = target.slice(0, wildcard);
      let base = prefix;
      if (base.endsWith(path.sep)) base = base.slice(0, -1);
      else base = path.dirname(base);
      if (base === "") base = configDir;
      exists = existsSync(base);
    }
    if (!exists) {
      findings.push({
        severity: "warning",
        path: `instructions[${index}]`,
        code: "instructions-missing",
        message: `The instruction path '${entry}' does not exist.`,
      });
    }
  });
}

function checkPlugins(
  config: Record<string, unknown>,
  configDir: string,
  findings: Finding[],
): void {
  const plugins = config.plugins;
  if (!Array.isArray(plugins)) return;

  plugins.forEach((entry, index) => {
    let target: string | undefined;
    if (typeof entry === "string") target = entry;
    else if (isPlainObject(entry) && typeof entry.package === "string") target = entry.package;
    if (!target || !isLocalShorthand(target)) return;

    const resolved = resolveFromDir(target, configDir);
    let isDirectory = false;
    try {
      isDirectory = statSync(resolved).isDirectory();
    } catch {
      isDirectory = false;
    }
    if (!isDirectory) {
      findings.push({
        severity: "warning",
        path: `plugins[${index}]`,
        code: "plugin-missing",
        message: `The local plugin path '${target}' is not an existing directory.`,
      });
    }
  });
}

function describePlugin(plugin: PluginEntry): string {
  const location = plugin.resolvedEntry || plugin.entry;
  return `${plugin.origins.join("+")} at '${location}'`;
}

function checkInventoryFindings(
  inventory: Awaited<ReturnType<typeof buildInventory>>,
  config: Record<string, unknown>,
  configDir: string,
  findings: Finding[],
): void {
  const byId = new Map<string, PluginEntry[]>();
  for (const plugin of inventory.plugins) {
    const list = byId.get(plugin.id) ?? [];
    list.push(plugin);
    byId.set(plugin.id, list);
  }
  for (const [id, list] of byId) {
    if (list.length > 1) {
      const places = list.map(describePlugin).join(", ");
      findings.push({
        severity: "error",
        path: "plugins",
        code: "plugin-duplicate-id",
        message: `Plugin id '${id}' appears ${list.length} times: ${places}.`,
      });
    }
  }

  for (const plugin of inventory.plugins) {
    if (!plugin.origins.includes("configured")) continue;
    // Scanned package entries carry a cache path, not a configured local path.
    if (plugin.scanned) continue;
    if (!isLocalShorthand(plugin.entry)) continue;
    const resolved = resolveFromDir(plugin.entry, configDir);
    let isFile = false;
    try {
      isFile = statSync(resolved).isFile();
    } catch {
      isFile = false;
    }
    if (isFile) {
      findings.push({
        severity: "error",
        path: "plugins",
        code: "plugin-not-directory",
        message: `The configured plugin path '${plugin.entry}' resolves to the file '${resolved}'. A configured plugin path must be a directory.`,
      });
    }
  }

  const instructionPaths = new Set<string>();
  for (const entry of inventory.instructions) {
    if (entry.exists) instructionPaths.add(safeRealPath(entry.resolved));
  }
  const overlapFiles = new Set<string>();
  for (const plugin of inventory.plugins) {
    for (const file of plugin.injectedFiles) {
      if (!file.endsWith(".md") && !file.endsWith(".txt")) continue;
      const real = safeRealPath(file);
      if (instructionPaths.has(real) && !overlapFiles.has(real)) {
        overlapFiles.add(real);
        findings.push({
          severity: "warning",
          path: "instructions",
          code: "plugin-instruction-overlap",
          message: `The instruction file '${file}' is loaded with the session context and also injected on every request by plugin '${plugin.id}'.`,
        });
      }
    }
  }

  for (const reference of inventory.references) {
    if (!reference.path || reference.exists === false) continue;
    const refDir = safeRealPath(reference.path);
    const reported = new Set<string>();
    for (const plugin of inventory.plugins) {
      for (const file of plugin.injectedFiles) {
        if (!file.endsWith(".md") && !file.endsWith(".txt")) continue;
        const real = safeRealPath(file);
        const relative = path.relative(refDir, real);
        if (relative === "" || relative.startsWith("..") || path.isAbsolute(relative)) continue;
        if (reported.has(real)) continue;
        reported.add(real);
        findings.push({
          severity: "info",
          path: `references.${reference.alias}`,
          code: "reference-injected-by-plugin",
          message: `The file '${file}' is inside reference '${reference.alias}' and is already injected on every request by plugin '${plugin.id}'. The reference exposes the directory on demand instead.`,
        });
      }
    }
  }
}

export async function runChecks({ config, configPath, includePackages }: CheckInput): Promise<Finding[]> {
  const findings: Finding[] = [];
  const schema = await getSchema();
  const configDir = path.dirname(configPath);

  const deprecatedPaths = new Set<string>();
  checkDeprecated(config, findings, deprecatedPaths);
  checkUnknownKeys(config, schema, findings, deprecatedPaths);
  checkSchemaKey(config, findings);
  checkReferences(config, configDir, findings);
  checkInstructions(config, configDir, findings);
  checkPlugins(config, configDir, findings);

  try {
    const inventory = await buildInventory({ config, configPath, includePackages });
    checkInventoryFindings(inventory, config, configDir, findings);
  } catch {
    // Inventory findings are best effort; a scan failure never blocks checks.
  }

  return findings;
}
