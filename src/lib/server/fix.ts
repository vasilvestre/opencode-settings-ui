import configReference from "$lib/reference-config.json";
import { getFieldReference, getFieldSection, type FieldReference, type ReferenceData } from "$lib/reference";
import type { DiffLine, FixOp, FixProposal } from "$lib/config-api";
import type { Finding } from "$lib/types";
import {
  extractJsonArray,
  formatFieldReference,
  isSecretKey,
  parseNdjsonText,
  redactConfig,
  rootFieldList,
  runCli,
} from "./analyze";
import { runChecks } from "./checks";
import { ConfigError } from "./error";
import { getScopePath, loadScope, parseScope, saveScope, type ConfigScope } from "./loader";
import { isPlainObject } from "./merger";
import { validateConfiguration } from "./operations";

const FIX_TIMEOUT_MS = 180000;
const MAX_SECTION_CHARS = 4000;
const REDACTED = "[redacted]";

export interface ProposeFixInput {
  scope: string;
  model?: string;
  path?: string;
}

function relatedReferenceEntries(findingPaths: string[]): Array<[string, FieldReference]> {
  const reference = configReference as ReferenceData;
  const roots = new Set<string>();
  const sections = new Set<string>();
  for (const findingPath of findingPaths) {
    roots.add(findingPath.split(".")[0]);
    const ref = getFieldReference("config", findingPath);
    if (ref?.section) sections.add(ref.section);
  }

  const entries: Array<[string, FieldReference]> = [];
  for (const [fieldPath, field] of Object.entries(reference.fields)) {
    const root = fieldPath.split(".")[0];
    if (roots.has(root) || (field.section !== null && sections.has(field.section))) {
      entries.push([fieldPath, field]);
    }
  }
  return entries;
}

function buildFixPrompt(config: Record<string, unknown>, findings: Finding[]): string {
  const redacted = redactConfig(config);
  const findingPaths = findings.map((finding) => finding.path);

  const fieldBlocks = new Set<string>();
  for (const findingPath of findingPaths) {
    const segments = findingPath.split(".");
    let prefix = "";
    for (const segment of segments) {
      prefix = prefix ? `${prefix}.${segment}` : segment;
      const block = formatFieldReference(prefix);
      if (block) fieldBlocks.add(block);
    }
  }
  for (const [fieldPath] of relatedReferenceEntries(findingPaths)) {
    const block = formatFieldReference(fieldPath);
    if (block) fieldBlocks.add(block);
  }

  const sectionTexts = new Map<string, string>();
  for (const findingPath of findingPaths) {
    const ref = getFieldReference("config", findingPath);
    const section = getFieldSection("config", ref?.section);
    if (section && !sectionTexts.has(section.title)) {
      const text = section.text.length > MAX_SECTION_CHARS
        ? `${section.text.slice(0, MAX_SECTION_CHARS)}...`
        : section.text;
      sectionTexts.set(section.title, `### Docs: ${section.title}\n${text}`);
    }
  }

  const findingLines = findings
    .map((finding) => `- [${finding.severity}] ${finding.path} (${finding.code}): ${finding.message}`)
    .join("\n");

  return [
    "You are fixing an OpenCode V2 configuration file.",
    "",
    "Reply with a JSON array only. Do not wrap it in markdown.",
    "Each item is one of these three shapes:",
    '  {"op":"set","path":"a.b.c","value":...}',
    '  {"op":"delete","path":"a.b.c"}',
    '  {"op":"move","from":"a.b","to":"c.d"}',
    "Use dotted paths into existing config objects.",
    "Preserve all existing user data and semantics. Only change what is needed to fix the findings.",
    "Do not invent keys or values that are not in the provided reference.",
    "Use move to relocate an entire existing subtree unchanged, including subtrees that contain \"[redacted]\" secrets: the server moves the real value without showing it to you. Prefer one move over many set and delete operations when a deprecated structure moves as a whole.",
    "Values shown as \"[redacted]\" are secrets. Never write \"[redacted]\" in an operation. Do not set or delete secret keys; move their subtree instead.",
    "Return [] when there is no safe fix.",
    "Do not use tools.",
    "",
    "Current configuration (secret-like values are redacted):",
    "```json",
    JSON.stringify(redacted, null, 2),
    "```",
    "",
    "Selected findings to fix:",
    findingLines,
    "",
    "Available root fields:",
    rootFieldList(),
    "",
    "Reference entries for the paths involved and possible target fields:",
    [...fieldBlocks].join("\n") || "(no matching reference entries)",
    "",
    "Documentation sections:",
    [...sectionTexts.values()].join("\n\n") || "(no matching documentation sections)",
  ].join("\n");
}

function isValidPath(value: unknown): value is string {
  if (typeof value !== "string" || value === "") return false;
  return value.split(".").every((segment) => segment !== "" && segment !== "..");
}

function parseOps(raw: unknown[]): FixOp[] {
  const ops: FixOp[] = [];
  for (const item of raw) {
    if (!isPlainObject(item)) continue;
    if (item.op === "set") {
      if (!isValidPath(item.path)) continue;
      if (!Object.prototype.hasOwnProperty.call(item, "value")) continue;
      ops.push({ op: "set", path: item.path, value: item.value });
    } else if (item.op === "delete") {
      if (!isValidPath(item.path)) continue;
      ops.push({ op: "delete", path: item.path });
    } else if (item.op === "move") {
      if (!isValidPath(item.from) || !isValidPath(item.to) || item.from === item.to) continue;
      ops.push({ op: "move", from: item.from, to: item.to });
    }
  }
  return ops;
}

function valueContainsRedacted(value: unknown): boolean {
  if (value === REDACTED) return true;
  if (Array.isArray(value)) return value.some(valueContainsRedacted);
  if (isPlainObject(value)) return Object.values(value).some(valueContainsRedacted);
  return false;
}

function valueContainsSecretKey(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(valueContainsSecretKey);
  if (isPlainObject(value)) {
    for (const [key, nested] of Object.entries(value)) {
      if (isSecretKey(key) || valueContainsSecretKey(nested)) return true;
    }
  }
  return false;
}

function getAtPath(root: unknown, parts: string[]): unknown {
  let current: unknown = root;
  for (const part of parts) {
    if (!isPlainObject(current) || !Object.prototype.hasOwnProperty.call(current, part)) return undefined;
    current = current[part];
  }
  return current;
}

function touchesSecret(result: Record<string, unknown>, parts: string[]): boolean {
  if (parts.some(isSecretKey)) return true;
  const existing = getAtPath(result, parts);
  if (existing === undefined) return false;
  return valueContainsSecretKey(existing);
}

function setAtPath(root: Record<string, unknown>, parts: string[], value: unknown): boolean {
  let current: Record<string, unknown> = root;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const part = parts[i];
    if (!isPlainObject(current)) return false;
    if (current[part] !== undefined && !isPlainObject(current[part])) return false;
    if (current[part] === undefined) current[part] = {};
    current = current[part] as Record<string, unknown>;
  }
  current[parts[parts.length - 1]] = value;
  return true;
}

function deleteAtPath(root: Record<string, unknown>, parts: string[]): void {
  let current: unknown = root;
  for (let i = 0; i < parts.length - 1; i += 1) {
    if (!isPlainObject(current)) return;
    current = current[parts[i]];
  }
  if (isPlainObject(current)) delete current[parts[parts.length - 1]];
}

function isPrefixPath(prefix: string[], path: string[]): boolean {
  return prefix.length <= path.length && prefix.every((part, index) => path[index] === part);
}

function applyMove(result: Record<string, unknown>, fromParts: string[], toParts: string[]): void {
  if (isPrefixPath(fromParts, toParts) || isPrefixPath(toParts, fromParts)) return;
  const source = getAtPath(result, fromParts);
  if (source === undefined) return;
  const target = getAtPath(result, toParts);
  if (target !== undefined) {
    if (!isPlainObject(target) || !isPlainObject(source)) return;
    Object.assign(target, source);
  } else if (!setAtPath(result, toParts, source)) {
    return;
  }
  deleteAtPath(result, fromParts);
}

function applyOps(config: Record<string, unknown>, ops: FixOp[]): Record<string, unknown> {
  const result = JSON.parse(JSON.stringify(config)) as Record<string, unknown>;
  for (const operation of ops) {
    if (operation.op === "move") {
      applyMove(result, operation.from.split("."), operation.to.split("."));
      continue;
    }
    const parts = operation.path.split(".");
    if (touchesSecret(result, parts)) continue;

    if (operation.op === "delete") {
      let current: unknown = result;
      for (let i = 0; i < parts.length - 1; i += 1) {
        if (!isPlainObject(current)) {
          current = undefined;
          break;
        }
        current = current[parts[i]];
      }
      if (isPlainObject(current)) delete current[parts[parts.length - 1]];
      continue;
    }

    if (valueContainsRedacted(operation.value)) continue;
    if (valueContainsSecretKey(operation.value)) continue;

    let current: Record<string, unknown> = result;
    let blocked = false;
    for (let i = 0; i < parts.length - 1; i += 1) {
      const part = parts[i];
      if (!Object.prototype.hasOwnProperty.call(current, part) || current[part] === undefined) {
        current[part] = {};
      }
      const next = current[part];
      if (!isPlainObject(next)) {
        blocked = true;
        break;
      }
      current = next;
    }
    if (!blocked) current[parts[parts.length - 1]] = operation.value;
  }
  return result;
}

function lineDiff(beforeText: string, afterText: string): DiffLine[] {
  const before = beforeText.split("\n");
  const after = afterText.split("\n");
  const n = before.length;
  const m = after.length;
  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      lcs[i][j] = before[i] === after[j]
        ? lcs[i + 1][j + 1] + 1
        : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }

  const diff: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (before[i] === after[j]) {
      diff.push({ type: "same", line: before[i] });
      i += 1;
      j += 1;
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
      diff.push({ type: "remove", line: before[i] });
      i += 1;
    } else {
      diff.push({ type: "add", line: after[j] });
      j += 1;
    }
  }
  while (i < n) {
    diff.push({ type: "remove", line: before[i] });
    i += 1;
  }
  while (j < m) {
    diff.push({ type: "add", line: after[j] });
    j += 1;
  }
  return diff;
}

function findingKey(finding: Finding): string {
  return `${finding.path}:${finding.code}:${finding.message}`;
}

async function validateCandidate(
  scope: ConfigScope,
  candidate: unknown,
  beforeConfig: Record<string, unknown>,
): Promise<{ valid: boolean; errors: string[] }> {
  if (!isPlainObject(candidate)) {
    return { valid: false, errors: ["The configuration must be a JSON object."] };
  }

  const errors: string[] = [];
  const validation = await validateConfiguration(candidate);
  if (!validation.isValid) {
    for (const issue of validation.errors) errors.push(`${issue.fieldPath}: ${issue.message}`);
  }

  const configPath = getScopePath(scope);
  const beforeErrors = new Set(
    (await runChecks({ config: beforeConfig, configPath, scope }))
      .filter((finding) => finding.severity === "error")
      .map(findingKey),
  );
  const afterFindings = await runChecks({ config: candidate, configPath, scope });
  for (const finding of afterFindings) {
    if (finding.severity === "error" && !beforeErrors.has(findingKey(finding))) {
      errors.push(`${finding.path}: ${finding.message}`);
    }
  }

  return { valid: errors.length === 0, errors };
}

export async function proposeFix({ scope: scopeInput, model, path }: ProposeFixInput): Promise<FixProposal> {
  const parsed = parseScope(scopeInput);
  if (parsed === "cli") throw new ConfigError("Fixes are not available for scope 'cli'");
  const scope: ConfigScope = parsed;
  const config = loadScope(scope) ?? {};
  const configPath = getScopePath(scope);
  const modelName = typeof model === "string" ? model : "";
  const findings = await runChecks({ config, configPath, scope });

  const selected = typeof path === "string" && path !== ""
    ? findings.filter((finding) => finding.path === path || finding.path.startsWith(`${path}.`))
    : findings;

  if (selected.length === 0) {
    return {
      ops: [],
      before: config,
      after: config,
      diff: [],
      valid: true,
      errors: [],
      message: path ? `No findings for '${path}'.` : "No findings to fix.",
      model: modelName,
      rawText: "",
    };
  }

  const prompt = buildFixPrompt(config, selected);
  const args = ["run", "--archived", "--format", "json"];
  if (modelName.trim() !== "") args.push("-m", modelName.trim());
  args.push(prompt);

  const { stdout } = await runCli(args, FIX_TIMEOUT_MS, "The AI fix timed out after 180 seconds.");
  const rawText = parseNdjsonText(stdout);
  const array = extractJsonArray(rawText);
  const ops = array ? parseOps(array) : [];
  const after = applyOps(config, ops);

  const validation = ops.length === 0
    ? { valid: true, errors: [] as string[] }
    : await validateCandidate(scope, after, config);
  const message = ops.length === 0
    ? rawText.trim() !== ""
      ? "The model did not return a usable fix."
      : "The model returned no fix."
    : "";

  return {
    ops,
    before: config,
    after,
    diff: lineDiff(JSON.stringify(config, null, 2), JSON.stringify(after, null, 2)),
    valid: validation.valid,
    errors: validation.errors,
    message,
    model: modelName,
    rawText,
  };
}

export async function applyFix({ scope: scopeInput, config }: { scope: string; config: unknown }): Promise<{ ok: true }> {
  const parsed = parseScope(scopeInput);
  if (parsed === "cli") throw new ConfigError("Fixes are not available for scope 'cli'");
  const scope: ConfigScope = parsed;
  if (!isPlainObject(config)) throw new ConfigError("The configuration must be a JSON object.");

  const current = loadScope(scope) ?? {};
  const validation = await validateCandidate(scope, config, current);
  if (!validation.valid) {
    throw new ConfigError(validation.errors.join(" "));
  }

  saveScope(scope, config);
  return { ok: true };
}
