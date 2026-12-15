import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ConfigError } from "./error";
import { homeDir } from "./loader";
import { isPlainObject } from "./merger";

const SCHEMA_URL = "https://opencode.ai/config.json";

export type ConfigSchema = Record<string, unknown>;

let current: ConfigSchema | null = null;
let refreshing: Promise<ConfigSchema> | null = null;

/** Bundled fallback written by the schema task; override with OPENCODE_SCHEMA_FALLBACK. */
function bundledSchemaPath(): string {
  return process.env.OPENCODE_SCHEMA_FALLBACK || path.resolve(process.cwd(), "src/lib/schemas/config.json");
}

function cacheSchemaPath(): string {
  const base = process.env.XDG_CACHE_HOME || path.join(homeDir(), ".cache");
  return path.join(base, "opencode-settings-ui", "config-schema.json");
}

const V2_REQUIRED_PROPERTIES = ["agents", "permissions", "policies", "plugins", "providers"];

/** A V2 schema has properties.agents/permissions/policies/plugins/providers and $defs. */
export function isV2Schema(value: unknown): value is ConfigSchema {
  if (!isPlainObject(value)) return false;
  if (!isPlainObject(value.properties)) return false;
  if (!isPlainObject(value.$defs)) return false;
  return V2_REQUIRED_PROPERTIES.every((key) => key in (value.properties as Record<string, unknown>));
}

function readJsonFile(filePath: string): unknown {
  try {
    return JSON.parse(readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

function loadValid(filePath: string): ConfigSchema | null {
  if (!existsSync(filePath)) return null;
  const parsed = readJsonFile(filePath);
  return isV2Schema(parsed) ? parsed : null;
}

function writeCache(schema: ConfigSchema): void {
  try {
    const cachePath = cacheSchemaPath();
    mkdirSync(path.dirname(cachePath), { recursive: true });
    writeFileSync(cachePath, JSON.stringify(schema, null, 2), "utf8");
  } catch {
    // Cache write failure is not fatal; the schema stays in memory.
  }
}

async function fetchSchema(): Promise<ConfigSchema> {
  let response: Response;
  try {
    response = await fetch(SCHEMA_URL, { signal: AbortSignal.timeout(10_000) });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new ConfigError(`Failed to fetch config schema: ${detail}`);
  }
  if (!response.ok) {
    throw new ConfigError(`Failed to fetch config schema: HTTP ${response.status}`);
  }
  let parsed: unknown;
  try {
    parsed = await response.json();
  } catch {
    throw new ConfigError("Failed to fetch config schema: response is not valid JSON");
  }
  if (!isV2Schema(parsed)) {
    throw new ConfigError("Fetched config schema is not an OpenCode V2 schema");
  }
  return parsed;
}

async function refreshSchema(): Promise<ConfigSchema> {
  if (!refreshing) {
    refreshing = fetchSchema()
      .then((schema) => {
        current = schema;
        writeCache(schema);
        return schema;
      })
      .finally(() => {
        refreshing = null;
      });
  }
  return refreshing;
}

export async function getSchema(): Promise<ConfigSchema> {
  if (current) return current;

  // Prefer the cache only when it is a valid V2 schema; a V1 cache must never win over a V2 bundled schema.
  const cached = loadValid(cacheSchemaPath());
  if (cached) {
    current = cached;
    return cached;
  }

  const bundled = loadValid(bundledSchemaPath());
  if (bundled) {
    current = bundled;
    void refreshSchema().catch(() => {});
    return bundled;
  }

  try {
    return await refreshSchema();
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new ConfigError(
      `No valid OpenCode V2 config schema available; the schema must be refreshed (${detail})`
    );
  }
}

/** Fetch the latest schema from opencode.ai, cache it, and return it. */
export async function updateSchema(): Promise<ConfigSchema> {
  // Drop the cached V1 file so a stale schema cannot survive a failed refresh.
  current = null;
  return refreshSchema();
}
