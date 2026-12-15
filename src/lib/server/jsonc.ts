/** Remove // and /* *\/ comments outside strings. */
export function stripJsonComments(content: string): string {
  let result = "";
  let inString = false;
  let inLineComment = false;
  let inBlockComment = false;
  let escapeNext = false;

  for (let i = 0; i < content.length; i++) {
    const ch = content[i];

    if (escapeNext) {
      if (inString) {
        result += "\\" + ch;
      }
      escapeNext = false;
      continue;
    }

    if (ch === "\\" && inString) {
      escapeNext = true;
      continue;
    }

    if (inLineComment) {
      if (ch === "\n") {
        inLineComment = false;
        result += ch;
      }
      continue;
    }

    if (inBlockComment) {
      if (ch === "*" && content[i + 1] === "/") {
        i++;
        inBlockComment = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = !inString;
      result += ch;
      continue;
    }

    if (!inString && ch === "/") {
      const next = content[i + 1];
      if (next === "/") {
        i++;
        inLineComment = true;
        continue;
      }
      if (next === "*") {
        i++;
        inBlockComment = true;
        continue;
      }
    }

    result += ch;
  }

  return result;
}

/** Remove commas that precede a closing brace or bracket. */
export function stripTrailingCommas(content: string): string {
  let result = "";
  let inString = false;
  let escapeNext = false;

  for (let i = 0; i < content.length; i++) {
    const ch = content[i];

    if (escapeNext) {
      result += ch;
      escapeNext = false;
      continue;
    }
    if (ch === "\\" && inString) {
      result += ch;
      escapeNext = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      result += ch;
      continue;
    }

    if (!inString && ch === ",") {
      let j = i + 1;
      while (j < content.length && /\s/.test(content[j])) j++;
      if (content[j] === "}" || content[j] === "]") {
        continue;
      }
    }

    result += ch;
  }

  return result;
}

export function parseJsonc(content: string, pathLabel: string): unknown {
  try {
    return JSON.parse(content);
  } catch {
    // fall through to JSONC handling
  }
  const cleaned = stripTrailingCommas(stripJsonComments(content));
  try {
    return JSON.parse(cleaned);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new ConfigParseError(pathLabel, detail);
  }
}

export class ConfigParseError extends Error {
  constructor(pathLabel: string, detail: string) {
    super(`Failed to parse config file '${pathLabel}': ${detail}`);
    this.name = "ConfigParseError";
  }
}

export function stringifyJson(value: unknown): string {
  return JSON.stringify(value, null, 2);
}
