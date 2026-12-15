import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import path from "node:path";
import type { InstructionEntry, Inventory, PluginEntry, PluginHooks, ReferenceEntry } from "$lib/types";
import { homeDir, type ConfigScope } from "./loader";
import { isPlainObject } from "./merger";

export interface InventoryInput {
  config: Record<string, unknown>;
  configPath: string;
  scope?: ConfigScope | string;
  includePackages?: boolean;
}

export function isHttpUrl(value: string): boolean {
  return value.startsWith("http://") || value.startsWith("https://");
}

export function isLocalShorthand(value: string): boolean {
  return value.startsWith(".") || value.startsWith("/") || value.startsWith("~");
}

export function expandHome(p: string): string {
  if (p === "~") return homeDir();
  if (p.startsWith("~/")) return path.join(homeDir(), p.slice(2));
  return p;
}

export function resolveFromDir(p: string, dir: string): string {
  const expanded = expandHome(p);
  return path.isAbsolute(expanded) ? expanded : path.resolve(dir, expanded);
}

function safeRealPath(p: string): string {
  try {
    return realpathSync(p);
  } catch {
    return p;
  }
}

function safeStat(p: string): { isDirectory: boolean; isFile: boolean; size: number } | null {
  try {
    const stat = statSync(p);
    return { isDirectory: stat.isDirectory(), isFile: stat.isFile(), size: stat.size };
  } catch {
    return null;
  }
}

function safeRead(p: string): string {
  try {
    return readFileSync(p, "utf8");
  } catch {
    return "";
  }
}

const PLUGIN_EXTENSIONS = new Set([".js", ".ts", ".mjs", ".cjs"]);
const GLOB_MAX_DEPTH = 5;
const GLOB_MAX_FILES = 200;

function globToRegExp(pattern: string): RegExp {
  let out = "";
  for (let i = 0; i < pattern.length; i += 1) {
    const ch = pattern[i];
    if (ch === "*") {
      if (pattern[i + 1] === "*") {
        out += ".*";
        i += 1;
        if (pattern[i + 1] === "/") i += 1;
      } else {
        out += "[^/]*";
      }
    } else if (ch === "?") {
      out += "[^/]";
    } else {
      out += ch.replace(/[.+^${}()|[\]\\]/g, "\\$&");
    }
  }
  return new RegExp(`^${out}$`);
}

function walkFiles(dir: string, depth: number, out: string[]): void {
  if (depth > GLOB_MAX_DEPTH || out.length >= GLOB_MAX_FILES) return;
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  for (const name of entries) {
    if (out.length >= GLOB_MAX_FILES) return;
    if (name === "node_modules" || name === ".git") continue;
    const full = path.join(dir, name);
    const stat = safeStat(full);
    if (!stat) continue;
    if (stat.isDirectory) walkFiles(full, depth + 1, out);
    else if (stat.isFile) out.push(full);
  }
}

function scanGlob(target: string): string[] {
  const wildcard = target.search(/[*?]/);
  if (wildcard === -1) return [];
  const prefix = target.slice(0, wildcard);
  let base = prefix;
  if (base.endsWith(path.sep)) base = base.slice(0, -1);
  else base = path.dirname(base);
  if (base === "") base = path.sep;
  if (!existsSync(base)) return [];
  const files: string[] = [];
  walkFiles(base, 0, files);
  const regex = globToRegExp(target);
  return files.filter((file) => regex.test(file)).sort();
}

function buildInstructions(config: Record<string, unknown>, configDir: string): InstructionEntry[] {
  const raw = config.instructions;
  if (!Array.isArray(raw)) return [];
  const out: InstructionEntry[] = [];

  for (const entry of raw) {
    if (typeof entry !== "string" || entry.trim() === "") continue;
    if (isHttpUrl(entry)) {
      out.push({ path: entry, resolved: entry, exists: true, source: "config" });
      continue;
    }
    const target = resolveFromDir(entry, configDir);
    if (target.search(/[*?]/) !== -1) {
      const matches = scanGlob(target);
      if (matches.length > 0) {
        for (const match of matches) {
          const stat = safeStat(match);
          out.push({
            path: entry,
            resolved: match,
            exists: true,
            size: stat ? stat.size : undefined,
            source: "config",
          });
        }
        continue;
      }
      const wildcard = target.search(/[*?]/);
      let base = target.slice(0, wildcard);
      if (base.endsWith(path.sep)) base = base.slice(0, -1);
      else base = path.dirname(base);
      if (base === "") base = configDir;
      out.push({ path: entry, resolved: base, exists: existsSync(base), source: "config" });
      continue;
    }
    const stat = safeStat(target);
    out.push({
      path: entry,
      resolved: target,
      exists: stat !== null,
      size: stat && stat.isFile ? stat.size : undefined,
      source: "config",
    });
  }
  return out;
}

function buildReferences(config: Record<string, unknown>, configDir: string): ReferenceEntry[] {
  const raw = config.references;
  if (!isPlainObject(raw)) return [];
  const out: ReferenceEntry[] = [];

  for (const [alias, value] of Object.entries(raw)) {
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (trimmed === "") continue;
      if (isLocalShorthand(trimmed)) {
        const resolved = resolveFromDir(trimmed, configDir);
        out.push({ alias, path: resolved, exists: existsSync(resolved) });
      } else {
        out.push({ alias, repository: trimmed });
      }
      continue;
    }
    if (!isPlainObject(value)) continue;

    const description = typeof value.description === "string" ? value.description : undefined;
    const localPath = typeof value.path === "string" ? value.path.trim() : "";
    if (localPath !== "") {
      const resolved = resolveFromDir(localPath, configDir);
      out.push({ alias, path: resolved, description, exists: existsSync(resolved) });
      continue;
    }
    const repository = typeof value.repository === "string" ? value.repository.trim() : "";
    const branch = typeof value.branch === "string" ? value.branch.trim() : undefined;
    out.push({
      alias,
      repository: repository || undefined,
      branch: branch || undefined,
      description,
    });
  }
  return out;
}

function packageNameFromEntry(entry: string): string {
  const at = entry.lastIndexOf("@");
  if (at > 0) return entry.slice(0, at);
  return entry;
}

function readPackageJson(dir: string): { name?: string; main?: string; module?: string; exports?: unknown } {
  const pkgPath = path.join(dir, "package.json");
  if (!existsSync(pkgPath)) return {};
  const text = safeRead(pkgPath);
  if (text === "") return {};
  try {
    const parsed: unknown = JSON.parse(text);
    if (!isPlainObject(parsed)) return {};
    return {
      name: typeof parsed.name === "string" ? parsed.name : undefined,
      main: typeof parsed.main === "string" ? parsed.main : undefined,
      module: typeof parsed.module === "string" ? parsed.module : undefined,
      exports: parsed.exports,
    };
  } catch {
    return {};
  }
}

function exportTarget(exportsField: unknown): string | undefined {
  if (typeof exportsField === "string") return exportsField;
  if (isPlainObject(exportsField)) {
    for (const key of [".", "./plugin"]) {
      const value = exportsField[key];
      if (typeof value === "string") return value;
      if (isPlainObject(value) && typeof value.import === "string") return value.import;
      if (isPlainObject(value) && typeof value.default === "string") return value.default;
    }
  }
  return undefined;
}

function listPluginSources(dir: string): string[] {
  const folder = path.join(dir, ".opencode", "plugins");
  let names: string[];
  try {
    names = readdirSync(folder);
  } catch {
    return [];
  }
  return names
    .filter((name) => PLUGIN_EXTENSIONS.has(path.extname(name)))
    .map((name) => path.join(folder, name))
    .filter((file) => safeStat(file)?.isFile === true)
    .sort();
}

function resolveDirectoryPlugin(dir: string): { entryFile?: string; pkgName?: string } {
  const pkg = readPackageJson(dir);
  const candidates: string[] = [];
  if (pkg.main) candidates.push(path.resolve(dir, pkg.main));
  const fromExports = exportTarget(pkg.exports);
  if (fromExports) candidates.push(path.resolve(dir, fromExports));
  for (const candidate of candidates) {
    if (safeStat(candidate)?.isFile) return { entryFile: candidate, pkgName: pkg.name };
  }
  const sources = listPluginSources(dir);
  if (sources.length > 0) return { entryFile: sources[0], pkgName: pkg.name };
  return { pkgName: pkg.name };
}

function detectPluginId(source: string, fallback: string): string {
  const pattern = /\bid\s*:\s*['"`]([^'"`\n]+)['"`]/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(source)) !== null) {
    const value = match[1].trim();
    // A template literal with ${...} is built at runtime, not an id literal.
    if (value === "" || value.includes("${")) continue;
    return value;
  }
  return fallback;
}

function detectHooks(source: string): PluginHooks {
  // Some plugins pass the hook name through a variable, so look for a hook
  // call plus the event name anywhere in the source.
  const usesHook = /\.hook\s*\(/.test(source);
  return {
    context: usesHook && /['"`]context['"`]/.test(source),
    compaction: usesHook && /['"`]compaction['"`]/.test(source),
    legacySystemTransform: /chat\.system\.transform/.test(source),
  };
}

function detectInjectedFiles(source: string, bases: string[]): string[] {
  const out = new Set<string>();
  const pattern = /['"`]([^'"`\n]+\.(?:md|txt))['"`]/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(source)) !== null) {
    const literal = match[1].trim();
    if (literal === "" || isHttpUrl(literal)) continue;
    const candidates: string[] = [];
    if (path.isAbsolute(literal) || literal.startsWith("~")) {
      candidates.push(expandHome(literal));
    } else {
      for (const base of bases) candidates.push(path.resolve(base, literal));
    }
    for (const candidate of candidates) {
      const stat = safeStat(candidate);
      if (stat && stat.isFile) {
        out.add(safeRealPath(candidate));
        break;
      }
    }
  }
  return [...out].sort();
}

function makePluginEntry(params: {
  id: string;
  entry: string;
  resolvedEntry: string;
  isDirectory: boolean;
  sourceFile?: string;
  source: string;
  bases: string[];
  origin: "configured" | "discovered";
  scanned?: boolean;
}): PluginEntry {
  return {
    id: params.id,
    origins: [params.origin],
    entry: params.entry,
    resolvedEntry: params.resolvedEntry,
    hooks: detectHooks(params.source),
    injectedFiles: detectInjectedFiles(params.source, params.bases),
    isDirectory: params.isDirectory,
    ...(params.scanned ? { scanned: true } : {}),
  };
}

function sourceBases(entryFile: string, dirPath: string | undefined, configDir: string, projectDir: string): string[] {
  const bases: string[] = [path.dirname(entryFile)];
  if (dirPath) {
    bases.push(dirPath, path.dirname(dirPath), path.dirname(path.dirname(dirPath)));
  } else {
    bases.push(path.dirname(path.dirname(entryFile)));
  }
  bases.push(configDir, projectDir);
  return [...new Set(bases)];
}

function readSourceFile(entryFile: string): string {
  if (entryFile === "") return "";
  const stat = safeStat(entryFile);
  if (!stat || !stat.isFile) return "";
  return safeRead(entryFile);
}

function buildConfiguredPlugin(params: {
  raw: string;
  configDir: string;
  projectDir: string;
}): PluginEntry {
  const { raw, configDir, projectDir } = params;
  const resolved = resolveFromDir(raw, configDir);
  const stat = safeStat(resolved);
  const isDirectory = stat?.isDirectory === true;
  const baseName = isDirectory
    ? path.basename(resolved)
    : path.basename(resolved, path.extname(resolved));

  let entryFile = resolved;
  let pkgName: string | undefined;
  if (isDirectory) {
    const found = resolveDirectoryPlugin(resolved);
    entryFile = found.entryFile ?? resolved;
    pkgName = found.pkgName;
  }
  const source = readSourceFile(entryFile);
  const sourceBase = isDirectory ? pkgName : undefined;
  const id = detectPluginId(source, sourceBase ?? baseName);
  const resolvedEntry = safeRealPath(entryFile);

  return makePluginEntry({
    id,
    entry: raw,
    resolvedEntry,
    isDirectory,
    sourceFile: entryFile,
    source,
    bases: sourceBases(entryFile, isDirectory ? resolved : undefined, configDir, projectDir),
    origin: "configured",
  });
}

const NPM_SCAN_MAX_FILES = 200;
const NPM_SCAN_MAX_BYTES = 2 * 1024 * 1024;

function npmCacheDir(): string {
  const override = process.env.OPENCODE_NPM_CACHE;
  if (override && override.trim() !== "") return expandHome(override.trim());
  return path.join(homeDir(), ".cache", "opencode", "npm");
}

function packageInSpecDir(specDir: string, name: string): string | undefined {
  const direct = path.join(specDir, "node_modules", name);
  if (safeStat(direct)?.isDirectory) return direct;
  let children: string[];
  try {
    children = readdirSync(specDir);
  } catch {
    return undefined;
  }
  const dirs = children.filter((child) => safeStat(path.join(specDir, child))?.isDirectory);
  // Prefer the highest numeric timestamp directory when several exist.
  dirs.sort((a, b) => {
    const na = /^\d+$/.test(a) ? Number(a) : -1;
    const nb = /^\d+$/.test(b) ? Number(b) : -1;
    return nb - na;
  });
  for (const child of dirs) {
    if (child === "node_modules") continue;
    const candidate = path.join(specDir, child, "node_modules", name);
    if (safeStat(candidate)?.isDirectory) return candidate;
  }
  for (const child of dirs) {
    if (child === "node_modules") continue;
    let grandchildren: string[];
    try {
      grandchildren = readdirSync(path.join(specDir, child));
    } catch {
      continue;
    }
    for (const grandchild of grandchildren) {
      if (grandchild === "node_modules") continue;
      const candidate = path.join(specDir, child, grandchild, "node_modules", name);
      if (safeStat(candidate)?.isDirectory) return candidate;
    }
  }
  return undefined;
}

function resolvePackageCacheDir(entry: string): string | undefined {
  const name = packageNameFromEntry(entry);
  const cacheDir = npmCacheDir();
  const scope = name.startsWith("@") ? name.split("/")[0] : "";
  const parent = scope ? path.join(cacheDir, scope) : cacheDir;
  // Inside a scope directory the spec folder uses the bare name, not the scope.
  const specName = scope ? name.slice(scope.length + 1) : name;
  const specEntry = scope && entry.startsWith(`${scope}/`) ? entry.slice(scope.length + 1) : entry;
  let children: string[];
  try {
    children = readdirSync(parent);
  } catch {
    return undefined;
  }
  const candidates = children.filter((child) => child === specName || child.startsWith(`${specName}@`));
  // Prefer an exact spec match, then the bare name, then alphabetical.
  candidates.sort((a, b) => {
    const aExact = a === specEntry ? 0 : 1;
    const bExact = b === specEntry ? 0 : 1;
    if (aExact !== bExact) return aExact - bExact;
    const aBare = a === specName ? 0 : 1;
    const bBare = b === specName ? 0 : 1;
    if (aBare !== bBare) return aBare - bBare;
    return a.localeCompare(b);
  });
  for (const child of candidates) {
    const found = packageInSpecDir(path.join(parent, child), name);
    if (found) return found;
  }
  return undefined;
}

function collectPackageSourceFiles(dir: string, out: string[], budget: { bytes: number }): void {
  if (out.length >= NPM_SCAN_MAX_FILES || budget.bytes <= 0) return;
  let names: string[];
  try {
    names = readdirSync(dir).sort();
  } catch {
    return;
  }
  for (const name of names) {
    if (out.length >= NPM_SCAN_MAX_FILES || budget.bytes <= 0) return;
    if (name === "node_modules" || name === ".git") continue;
    const full = path.join(dir, name);
    const stat = safeStat(full);
    if (!stat) continue;
    if (stat.isDirectory) {
      collectPackageSourceFiles(full, out, budget);
      continue;
    }
    if (!stat.isFile) continue;
    if (name.endsWith(".d.ts") || name.endsWith(".map")) continue;
    if (!PLUGIN_EXTENSIONS.has(path.extname(name))) continue;
    budget.bytes -= Math.min(stat.size, budget.bytes);
    out.push(full);
  }
}

function packageEntryFile(
  dir: string,
  pkg: { main?: string; module?: string; exports?: unknown },
): string | undefined {
  const candidates: string[] = [];
  if (pkg.main) candidates.push(path.resolve(dir, pkg.main));
  if (pkg.module) candidates.push(path.resolve(dir, pkg.module));
  const fromExports = exportTarget(pkg.exports);
  if (fromExports) candidates.push(path.resolve(dir, fromExports));
  for (const candidate of candidates) {
    if (safeStat(candidate)?.isFile) return candidate;
  }
  return undefined;
}

function buildScannedPackagePlugin(entry: string): PluginEntry | undefined {
  const dir = resolvePackageCacheDir(entry);
  if (!dir) return undefined;
  const pkg = readPackageJson(dir);
  const files: string[] = [];
  const mainFile = packageEntryFile(dir, pkg);
  // The entry point can live in a hidden folder such as .opencode/.
  if (mainFile) files.push(mainFile);
  collectPackageSourceFiles(dir, files, { bytes: NPM_SCAN_MAX_BYTES });
  const uniqueFiles = [...new Set(files)];
  const source = uniqueFiles.map((file) => safeRead(file)).join("\n");
  const entryPath = mainFile ?? dir;
  const id = detectPluginId(source, pkg.name ?? packageNameFromEntry(entry));
  const bases = mainFile ? [dir, path.dirname(mainFile)] : [dir];
  return makePluginEntry({
    id,
    entry: entryPath,
    resolvedEntry: safeRealPath(entryPath),
    isDirectory: true,
    source,
    bases,
    origin: "configured",
    scanned: true,
  });
}

function buildPackagePlugin(entry: string, includePackages: boolean): PluginEntry {
  if (includePackages) {
    try {
      const scanned = buildScannedPackagePlugin(entry);
      if (scanned) return scanned;
    } catch {
      // Package scan is best effort; fall back to the name-only entry.
    }
  }
  const id = packageNameFromEntry(entry);
  return makePluginEntry({
    id,
    entry,
    resolvedEntry: "",
    isDirectory: false,
    source: "",
    bases: [],
    origin: "configured",
  });
}

function buildDiscoveredPlugin(params: {
  fullPath: string;
  isDirectory: boolean;
  configDir: string;
  projectDir: string;
}): PluginEntry {
  const { fullPath, isDirectory, configDir, projectDir } = params;
  if (isDirectory) {
    const found = resolveDirectoryPlugin(fullPath);
    const entryFile = found.entryFile ?? fullPath;
    const source = readSourceFile(entryFile);
    const baseName = path.basename(fullPath);
    const id = detectPluginId(source, found.pkgName ?? baseName);
    return makePluginEntry({
      id,
      entry: fullPath,
      resolvedEntry: safeRealPath(entryFile),
      isDirectory: true,
      sourceFile: entryFile,
      source,
      bases: sourceBases(entryFile, fullPath, configDir, projectDir),
      origin: "discovered",
    });
  }
  const source = readSourceFile(fullPath);
  const baseName = path.basename(fullPath, path.extname(fullPath));
  const id = detectPluginId(source, baseName);
  const resolved = safeRealPath(fullPath);
  return makePluginEntry({
    id,
    entry: fullPath,
    resolvedEntry: resolved,
    isDirectory: false,
    sourceFile: fullPath,
    source,
    bases: sourceBases(fullPath, undefined, configDir, projectDir),
    origin: "discovered",
  });
}

function buildPlugins(params: {
  config: Record<string, unknown>;
  configDir: string;
  projectDir: string;
  includePackages?: boolean;
}): PluginEntry[] {
  const { config, configDir, projectDir } = params;
  const includePackages = params.includePackages === true;
  const plugins: PluginEntry[] = [];
  const byKey = new Map<string, PluginEntry>();

  const add = (key: string, plugin: PluginEntry): void => {
    const existing = byKey.get(key);
    if (existing) {
      if (!existing.origins.includes(plugin.origins[0])) existing.origins.push(plugin.origins[0]);
      return;
    }
    byKey.set(key, plugin);
    plugins.push(plugin);
  };

  const rawPlugins = config.plugins;
  if (Array.isArray(rawPlugins)) {
    for (const value of rawPlugins) {
      let target: string | undefined;
      if (typeof value === "string") target = value.trim();
      else if (isPlainObject(value) && typeof value.package === "string") target = value.package.trim();
      if (!target || target === "") continue;
      // Negated and wildcard entries do not name a plugin we can inspect.
      if (target.startsWith("-") || target.startsWith("*")) continue;

      if (!isLocalShorthand(target)) {
        const plugin = buildPackagePlugin(target, includePackages);
        add(`package:${plugin.id}`, plugin);
        continue;
      }
      const resolved = resolveFromDir(target, configDir);
      const plugin = buildConfiguredPlugin({ raw: target, configDir, projectDir });
      add(`path:${safeRealPath(resolved)}`, plugin);
    }
  }

  const discoveryDirs = [
    path.join(configDir, "plugins"),
    path.join(projectDir, ".opencode", "plugins"),
  ];
  for (const dir of discoveryDirs) {
    if (!safeStat(dir)?.isDirectory) continue;
    let names: string[];
    try {
      names = readdirSync(dir);
    } catch {
      continue;
    }
    for (const name of names.sort()) {
      const fullPath = path.join(dir, name);
      const stat = safeStat(fullPath);
      if (!stat) continue;
      if (stat.isDirectory) {
        const plugin = buildDiscoveredPlugin({ fullPath, isDirectory: true, configDir, projectDir });
        add(`path:${safeRealPath(fullPath)}`, plugin);
      } else if (stat.isFile && PLUGIN_EXTENSIONS.has(path.extname(name))) {
        const plugin = buildDiscoveredPlugin({ fullPath, isDirectory: false, configDir, projectDir });
        add(`path:${safeRealPath(fullPath)}`, plugin);
      }
    }
  }

  return plugins;
}

export async function buildInventory({ config, configPath, includePackages }: InventoryInput): Promise<Inventory> {
  const configDir = path.dirname(configPath);
  const projectDir = process.env.OPENCODE_PROJECT_DIR || process.cwd();

  let instructions: InstructionEntry[] = [];
  let references: ReferenceEntry[] = [];
  let plugins: PluginEntry[] = [];
  try {
    instructions = buildInstructions(config, configDir);
  } catch {
    instructions = [];
  }
  try {
    references = buildReferences(config, configDir);
  } catch {
    references = [];
  }
  try {
    plugins = buildPlugins({ config, configDir, projectDir, includePackages });
  } catch {
    plugins = [];
  }
  return { instructions, references, plugins };
}
