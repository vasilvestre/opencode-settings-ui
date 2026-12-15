import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { ConfigError, isPermissionError } from "./error";
import { parseJsonc, stringifyJson } from "./jsonc";
import { isPlainObject } from "./merger";

export type ConfigScope = "global" | "project" | "custom";
export type AnyScope = ConfigScope | "cli";

export interface ConfigSource {
  scope: ConfigScope;
  path: string;
  content: Record<string, unknown>;
}

const PROJECT_FILENAMES = ["opencode.jsonc", "opencode.json"];
const OPENCODE_DIR_FILENAMES = ["opencode.jsonc", "opencode.json"];

export function parseScope(value: unknown): AnyScope {
  if (typeof value !== "string") throw new ConfigError(`Invalid scope: '${String(value)}'`);
  const lower = value.toLowerCase();
  if (lower === "global" || lower === "project" || lower === "custom" || lower === "cli") {
    return lower;
  }
  throw new ConfigError(`Invalid config scope: '${value}'`);
}

export function homeDir(): string {
  const home = process.env.HOME || homedir();
  if (!home) throw new ConfigError("Could not determine home directory");
  return home;
}

export function globalConfigDir(): string {
  return path.join(homeDir(), ".config", "opencode");
}

export function cliConfigPath(): string {
  return path.join(globalConfigDir(), "cli.json");
}

function projectBaseDir(): string {
  return process.env.OPENCODE_PROJECT_DIR || process.cwd();
}

/** Paths that might hold the global config, in resolution order. */
function globalCandidates(): string[] {
  const dir = globalConfigDir();
  return PROJECT_FILENAMES.map((name) => path.join(dir, name));
}

function configCandidatesInDir(dir: string): string[] {
  return [
    ...PROJECT_FILENAMES.map((name) => path.join(dir, name)),
    ...OPENCODE_DIR_FILENAMES.map((name) => path.join(dir, ".opencode", name)),
  ];
}

/** Walk from base dir up to the git root (inclusive). Closest dir first. */
function walkUpToGitRoot(base: string): string[] {
  const dirs: string[] = [];
  let dir = base;
  for (;;) {
    dirs.push(dir);
    if (existsSync(path.join(dir, ".git"))) break;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return dirs;
}

function existingCandidate(candidates: string[]): string | undefined {
  return candidates.find((candidate) => existsSync(candidate));
}

export function globalConfigPath(): string {
  return existingCandidate(globalCandidates()) ?? globalCandidates()[0];
}

/** Closest existing project config, or the path for a new project config. */
export function projectConfigPath(): string {
  const base = projectBaseDir();
  for (const dir of walkUpToGitRoot(base)) {
    const found = existingCandidate(configCandidatesInDir(dir));
    if (found) return found;
  }
  return path.join(base, "opencode.jsonc");
}

export function customConfigPath(): string {
  const custom = process.env.OPENCODE_CONFIG;
  if (!custom) throw new ConfigError("Invalid config scope: 'custom'");
  return custom;
}

export function getScopePath(scope: AnyScope): string {
  switch (scope) {
    case "global":
      return globalConfigPath();
    case "project":
      return projectConfigPath();
    case "custom":
      return customConfigPath();
    case "cli":
      return cliConfigPath();
  }
}

export function scopeExists(scope: AnyScope): boolean {
  try {
    return existsSync(getScopePath(scope));
  } catch {
    return false;
  }
}

function loadFromPath(candidatePath: string, scope: ConfigScope): ConfigSource | null {
  if (!existsSync(candidatePath)) return null;
  let contentStr: string;
  try {
    contentStr = readFileSync(candidatePath, "utf8");
  } catch (err) {
    if (isPermissionError(err)) {
      throw new ConfigError(`Permission denied accessing config file: '${candidatePath}'`);
    }
    const detail = err instanceof Error ? err.message : String(err);
    throw new ConfigError(`Failed to read config file '${candidatePath}': ${detail}`);
  }

  const content = parseJsonc(contentStr, candidatePath);
  if (!isPlainObject(content)) {
    throw new ConfigError(`Invalid config format in '${candidatePath}': Config must be a JSON object`);
  }
  return { scope, path: candidatePath, content };
}

function loadGlobal(): ConfigSource | null {
  return loadFromPath(globalConfigPath(), "global");
}

/**
 * Load every project config between the git root and the project dir.
 * Ordered lowest to highest precedence: outermost dir first, closest dir last.
 */
function loadProjectHierarchy(): ConfigSource[] {
  const dirs = walkUpToGitRoot(projectBaseDir());
  const sources: ConfigSource[] = [];
  for (const dir of [...dirs].reverse()) {
    const found = existingCandidate(configCandidatesInDir(dir));
    if (!found) continue;
    const source = loadFromPath(found, "project");
    if (source) sources.push(source);
  }
  return sources;
}

function loadCustom(): ConfigSource | null {
  const custom = process.env.OPENCODE_CONFIG;
  if (!custom) return null;
  return loadFromPath(custom, "custom");
}

export function loadAllSources(): ConfigSource[] {
  const sources: ConfigSource[] = [];
  const global = loadGlobal();
  if (global) sources.push(global);
  sources.push(...loadProjectHierarchy());
  const custom = loadCustom();
  if (custom) sources.push(custom);
  return sources;
}

export function loadScope(scope: AnyScope): Record<string, unknown> | null {
  switch (scope) {
    case "global":
      return loadGlobal()?.content ?? null;
    case "project": {
      const hierarchy = loadProjectHierarchy();
      return hierarchy.length ? hierarchy[hierarchy.length - 1].content : null;
    }
    case "custom":
      return loadCustom()?.content ?? null;
    case "cli": {
      const source = loadFromPath(cliConfigPath(), "global");
      return source?.content ?? null;
    }
  }
}

export function saveScope(scope: AnyScope, config: unknown): void {
  if (!isPlainObject(config)) {
    throw new ConfigError("Config must be a JSON object");
  }
  const targetPath = getScopePath(scope);
  const parent = path.dirname(targetPath);
  try {
    mkdirSync(parent, { recursive: true });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new ConfigError(`Failed to write config file '${parent}': ${detail}`);
  }

  const serialized = stringifyJson(config);
  try {
    writeFileSync(targetPath, serialized, "utf8");
  } catch (err) {
    if (isPermissionError(err)) {
      throw new ConfigError(`Permission denied accessing config file: '${targetPath}'`);
    }
    const detail = err instanceof Error ? err.message : String(err);
    throw new ConfigError(`Failed to write config file '${targetPath}': ${detail}`);
  }
}
