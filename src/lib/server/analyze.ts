import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { getFieldReference, getFieldSection, type ReferenceData } from "$lib/reference";
import configReference from "$lib/reference-config.json";
import type { AISuggestion, AnalyzeResult } from "$lib/config-api";
import type { Inventory } from "$lib/types";
import { runChecks } from "./checks";
import { ConfigError } from "./error";
import { buildInventory } from "./inventory";
import { getScopePath, loadScope, parseScope, type ConfigScope } from "./loader";
import { isPlainObject } from "./merger";

const SECRET_KEY = /key|token|secret|password|credential/i;

export function isSecretKey(key: string): boolean {
  return SECRET_KEY.test(key);
}
const MAX_OUTPUT_CHARS = 50000;
const MAX_SECTION_CHARS = 4000;
const ANALYZE_TIMEOUT_MS = 180000;
const MODELS_TIMEOUT_MS = 30000;
const MODELS_CACHE_MS = 5 * 60 * 1000;

function redactValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactValue);
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value)) {
      out[key] = SECRET_KEY.test(key) ? "[redacted]" : redactValue(nested);
    }
    return out;
  }
  return value;
}

/** Deep-copy the config and mask values of secret-like keys. */
export function redactConfig(value: unknown): unknown {
  return redactValue(value);
}

function collectPaths(value: unknown, prefix: string, out: Set<string>): void {
  if (isPlainObject(value)) {
    for (const [key, nested] of Object.entries(value)) {
      const fieldPath = prefix ? `${prefix}.${key}` : key;
      out.add(fieldPath);
      collectPaths(nested, fieldPath, out);
    }
  } else if (Array.isArray(value)) {
    for (const item of value) collectPaths(item, prefix, out);
  }
}

export function formatFieldReference(fieldPath: string): string | null {
  const ref = getFieldReference("config", fieldPath);
  if (!ref) return null;
  const lines = [`### ${fieldPath}`];
  lines.push(`type: ${ref.type}`);
  if (ref.deprecated) lines.push("deprecated: true");
  if (ref.description) lines.push(`description: ${ref.description}`);
  if (ref.enum.length > 0) lines.push(`enum: ${JSON.stringify(ref.enum)}`);
  if (ref.default !== null && ref.default !== undefined) lines.push(`default: ${JSON.stringify(ref.default)}`);
  if (ref.examples.length > 0) lines.push(`examples: ${JSON.stringify(ref.examples)}`);
  if (ref.section) lines.push(`section: ${ref.section}`);
  return lines.join("\n");
}

export function rootFieldList(): string {
  const reference = configReference as ReferenceData;
  const lines: string[] = [];
  for (const [key, field] of Object.entries(reference.fields)) {
    if (key.includes(".")) continue;
    const description = field.description || "(no description)";
    lines.push(`- ${key}: ${description}`);
  }
  return lines.join("\n");
}

export function buildPrompt(
  config: Record<string, unknown>,
  findings: Array<{ severity: string; path: string; code: string; message: string }>,
  inventory: Inventory | null = null,
): string {
  const redacted = redactConfig(config);
  const configPaths = new Set<string>();
  collectPaths(config, "", configPaths);

  const fieldBlocks: string[] = [];
  const sectionTexts = new Map<string, string>();
  for (const fieldPath of configPaths) {
    const block = formatFieldReference(fieldPath);
    if (block) fieldBlocks.push(block);
    const ref = getFieldReference("config", fieldPath);
    const section = getFieldSection("config", ref?.section);
    if (section && !sectionTexts.has(section.title)) {
      const text = section.text.length > MAX_SECTION_CHARS
        ? `${section.text.slice(0, MAX_SECTION_CHARS)}...`
        : section.text;
      sectionTexts.set(section.title, `### Docs: ${section.title}\n${text}`);
    }
  }

  const findingLines = findings.length
    ? findings.map((f) => `- [${f.severity}] ${f.path} (${f.code}): ${f.message}`).join("\n")
    : "No static findings.";

  const inventoryJson = inventory ? JSON.stringify(inventory) : "null";

  return [
    "You are reviewing an OpenCode V2 configuration file.",
    "",
    "Reply with a JSON array only. Do not wrap it in markdown.",
    "Each item is an object with the keys path, severity, message, suggestion and optionally source.",
    "severity must be one of error, warning, info.",
    "path may point to a config path or an inventory location (plugins, instructions, or a plugin id).",
    "Only propose changes supported by the provided schema or docs.",
    "Only use keys that exist in the schema. Do not invent field names or unsupported values.",
    "Return [] when there is nothing useful to report.",
    "Do not use tools.",
    "Write message and suggestion in plain English, one or two short sentences.",
    "",
    "Current configuration (secret-like values are redacted):",
    "```json",
    JSON.stringify(redacted, null, 2),
    "```",
    "",
    "Static check findings:",
    findingLines,
    "",
    "Prompt sources inventory (paths, ids and hooks only, no secret values):",
    "```json",
    inventoryJson,
    "```",
    "",
    "Check the prompt sources inventory for overlap or wrong usage between instructions, references and plugins.",
    "Look for a plugin re-injecting a file already listed in instructions, a duplicate plugin id, an instruction file loaded once when durability needs a plugin, or a reference whose description duplicates content injected automatically.",
    "",
    "Available root fields:",
    rootFieldList(),
    "",
    "Field reference for paths present in the configuration:",
    fieldBlocks.join("\n") || "(no matching reference entries)",
    "",
    "Documentation sections:",
    [...sectionTexts.values()].join("\n\n") || "(no matching documentation sections)",
  ].join("\n");
}

export function runCli(
  args: string[],
  timeoutMs: number,
  timeoutMessage: string,
): Promise<{ stdout: string; stderr: string }> {
  const bin = process.env.OPENCODE_BIN || "opencode";
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, {
      cwd: tmpdir(),
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    let settled = false;

    const finish = (fn: () => void): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn();
    };

    const timer = setTimeout(() => {
      child.kill();
      finish(() => reject(new Error(timeoutMessage)));
    }, timeoutMs);

    child.stdout.on("data", (chunk: Buffer) => {
      if (stdout.length < MAX_OUTPUT_CHARS) stdout += chunk.toString("utf8").slice(0, MAX_OUTPUT_CHARS - stdout.length);
    });
    child.stderr.on("data", (chunk: Buffer) => {
      if (stderr.length < MAX_OUTPUT_CHARS) stderr += chunk.toString("utf8").slice(0, MAX_OUTPUT_CHARS - stderr.length);
    });
    child.on("error", (err) => {
      finish(() => reject(new Error(`Could not start '${bin}': ${err.message}`)));
    });
    child.on("close", (code) => {
      if (code !== 0) {
        const detail = stderr.trim() || `exit code ${String(code)}`;
        finish(() => reject(new Error(`'${bin}' failed: ${detail}`)));
        return;
      }
      finish(() => resolve({ stdout, stderr }));
    });
  });
}

export function parseNdjsonText(stdout: string): string {
  let text = "";
  for (const line of stdout.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (
        isPlainObject(parsed) &&
        parsed.type === "text" &&
        isPlainObject(parsed.part) &&
        typeof parsed.part.text === "string"
      ) {
        text += parsed.part.text;
      }
    } catch {
      // Ignore lines that are not JSON objects.
    }
  }
  return text;
}

export function extractJsonArray(text: string): unknown[] | null {
  let candidate = text.trim();
  const fence = candidate.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) candidate = fence[1].trim();

  const start = candidate.indexOf("[");
  if (start === -1) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < candidate.length; i += 1) {
    const ch = candidate[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "[") depth += 1;
    else if (ch === "]") {
      depth -= 1;
      if (depth === 0) {
        try {
          const parsed: unknown = JSON.parse(candidate.slice(start, i + 1));
          return Array.isArray(parsed) ? parsed : null;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function validateSuggestions(raw: unknown[]): AISuggestion[] {
  const out: AISuggestion[] = [];
  for (const item of raw) {
    if (!isPlainObject(item)) continue;
    if (typeof item.path !== "string" || item.path === "") continue;
    if (item.severity !== "error" && item.severity !== "warning" && item.severity !== "info") continue;
    if (typeof item.message !== "string" || typeof item.suggestion !== "string") continue;
    const suggestion: AISuggestion = {
      path: item.path,
      severity: item.severity,
      message: item.message,
      suggestion: item.suggestion,
    };
    if (typeof item.source === "string" && item.source !== "") suggestion.source = item.source;
    out.push(suggestion);
  }
  return out;
}

export interface AnalyzeInput {
  scope: string;
  model?: string;
  includePackages?: boolean;
}

export async function analyzeConfig({ scope: scopeInput, model, includePackages }: AnalyzeInput): Promise<AnalyzeResult> {
  const parsed = parseScope(scopeInput);
  if (parsed === "cli") throw new ConfigError("Analysis is not available for scope 'cli'");
  const scope: ConfigScope = parsed;
  const config = loadScope(scope) ?? {};
  const configPath = getScopePath(scope);
  const findings = await runChecks({ config, configPath, scope, includePackages });
  let inventory: Inventory | null = null;
  try {
    inventory = await buildInventory({ config, configPath, scope, includePackages });
  } catch {
    inventory = null;
  }

  const prompt = buildPrompt(config, findings, inventory);
  const args = ["run", "--archived", "--format", "json"];
  if (typeof model === "string" && model.trim() !== "") args.push("-m", model.trim());
  args.push(prompt);

  const { stdout } = await runCli(
    args,
    ANALYZE_TIMEOUT_MS,
    "The AI analysis timed out after 180 seconds.",
  );
  const rawText = parseNdjsonText(stdout);
  const array = extractJsonArray(rawText);
  const suggestions = array ? validateSuggestions(array) : [];
  return { suggestions, model: typeof model === "string" ? model : "", rawText };
}

let modelsCache: { timestamp: number; models: string[] } | null = null;

export async function listModels(): Promise<{ models: string[]; error?: string }> {
  if (modelsCache && Date.now() - modelsCache.timestamp < MODELS_CACHE_MS) {
    return { models: modelsCache.models };
  }
  try {
    let stdout: string;
    try {
      ({ stdout } = await runCli(["models"], MODELS_TIMEOUT_MS, `'opencode models' timed out after ${MODELS_TIMEOUT_MS / 1000} seconds.`));
    } catch {
      // The background service may be down or its port taken; a private server still lists models.
      ({ stdout } = await runCli(["models", "--standalone"], MODELS_TIMEOUT_MS, `'opencode models --standalone' timed out after ${MODELS_TIMEOUT_MS / 1000} seconds.`));
    }
    const models = stdout
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "");
    modelsCache = { timestamp: Date.now(), models };
    return { models };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { models: [], error: message };
  }
}
