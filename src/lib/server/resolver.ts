import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { ConfigError } from "./error";
import { isPlainObject } from "./merger";

/**
 * Resolve {env:VAR_NAME} and {file:path} variables in a config value.
 * Matches the Rust resolver, including its circular reference tracking.
 */
export function resolveVariables(value: unknown): unknown {
  const resolver = new VariableResolver();
  return resolver.resolveValue(value);
}

class VariableResolver {
  private visited = new Set<string>();

  resolveValue(value: unknown): unknown {
    if (typeof value === "string") return this.resolveString(value);
    if (Array.isArray(value)) return value.map((item) => this.resolveValue(item));
    if (isPlainObject(value)) {
      const resolved: Record<string, unknown> = {};
      for (const [key, val] of Object.entries(value)) {
        resolved[key] = this.resolveValue(val);
      }
      return resolved;
    }
    return value;
  }

  private resolveString(s: string): string {
    if (!s.includes("{") || !s.includes("}")) return s;

    let result = s;
    let changed = true;

    while (changed) {
      changed = false;
      const before = result;

      for (;;) {
        const start = result.indexOf("{env:");
        if (start === -1) break;
        const close = result.indexOf("}", start + 5);
        if (close === -1) break;
        const fullVar = result.slice(start, close + 1);
        const varName = result.slice(start + 5, close);

        if (this.visited.has(fullVar)) {
          throw new ConfigError(`Circular variable reference detected: ${[...this.visited].join(" -> ")}`);
        }
        this.visited.add(fullVar);

        const envValue = process.env[varName];
        if (envValue === undefined) {
          throw new ConfigError(`Environment variable '${varName}' not found`);
        }
        result = result.slice(0, start) + envValue + result.slice(close + 1);
        changed = true;
      }

      for (;;) {
        const start = result.indexOf("{file:");
        if (start === -1) break;
        const close = result.indexOf("}", start + 6);
        if (close === -1) break;
        const fullVar = result.slice(start, close + 1);
        const filePath = result.slice(start + 6, close);

        if (this.visited.has(fullVar)) {
          throw new ConfigError(`Circular variable reference detected: ${[...this.visited].join(" -> ")}`);
        }
        this.visited.add(fullVar);

        const expanded = expandHomeDir(filePath);
        let content: string;
        try {
          content = readFileSync(expanded, "utf8");
        } catch {
          throw new ConfigError(`File referenced in config not found: '${filePath}'`);
        }
        const trimmed = content.trimEnd();
        result = result.slice(0, start) + trimmed + result.slice(close + 1);
        changed = true;
      }

      if (result === before) break;
    }

    return result;
  }
}

function expandHomeDir(p: string): string {
  if (p === "~") return homedir();
  if (p.startsWith("~/")) return path.join(homedir(), p.slice(2));
  return p;
}
