import { json } from "@sveltejs/kit";
import type { RequestEvent } from "@sveltejs/kit";
import { ConfigError } from "$lib/server/error";
import * as ops from "$lib/server/operations";

type Body = Record<string, unknown>;

const handlers: Record<string, (body: Body) => unknown> = {
  load: (body) => (body.scope === undefined ? ops.loadMergedConfig() : ops.loadConfigScope(body.scope)),
  save: (body) => ops.saveConfigScope(body.scope, body.config),
  sources: () => ops.getConfigSources(),
  path: (body) => ({ path: ops.getConfigPath(body.scope) }),
  exists: (body) => ({ exists: ops.configScopeExists(body.scope) }),
  "boolean-options": () => ops.getBooleanOptions(),
  options: (body) =>
    body.scope === undefined ? ops.getAllOptions() : ops.getOptionsFromScope(body.scope),
  toggle: (body) => ops.toggleOption(body.scope, body.path, body.currentValue),
  update: (body) => ops.updateOption(body.scope, body.path, body.value),
  "add-array-item": (body) =>
    ops.addArrayItem(body.scope, body.arrayPath, body.item, body.position as number | null | undefined),
  "remove-array-item": (body) => ops.removeArrayItem(body.scope, body.arrayPath, body.index),
  "reorder-array-item": (body) =>
    ops.reorderArrayItem(body.scope, body.arrayPath, body.fromIndex, body.toIndex),
  validate: (body) => ops.validateConfiguration(body.config),
  constraints: (body) => ops.getValidationConstraints(body.path),
  "validate-value": (body) => ops.validateOptionValue(body.path, body.value),
};

async function handle({ params, request }: RequestEvent): Promise<Response> {
  const op = params.op ?? "";
  const handler = handlers[op];
  if (!handler) return json({ error: `Unknown config operation: '${op}'` }, { status: 404 });

  let body: Body = {};
  const text = await request.text();
  if (text.trim() !== "") {
    try {
      const parsed = JSON.parse(text);
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        return json({ error: "Request body must be a JSON object" }, { status: 400 });
      }
      body = parsed as Body;
    } catch {
      return json({ error: "Request body must be valid JSON" }, { status: 400 });
    }
  }

  try {
    const result = await handler(body);
    return json(result === undefined ? { ok: true } : result);
  } catch (err) {
    if (err instanceof ConfigError) {
      return json({ error: err.message }, { status: 400 });
    }
    const message = err instanceof Error ? err.message : String(err);
    return json({ error: message }, { status: 500 });
  }
}

export const POST = handle;
export const PUT = handle;
