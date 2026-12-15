import { json } from "@sveltejs/kit";
import { ConfigError } from "$lib/server/error";
import { parseScope } from "$lib/server/loader";
import { proposeFix } from "$lib/server/fix";

export async function POST({ request }: { request: Request }): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid JSON body" }, { status: 400 });
  }

  try {
    if (typeof body !== "object" || body === null) {
      throw new ConfigError("Invalid request body");
    }
    const record = body as Record<string, unknown>;
    const scope = parseScope(record.scope ?? "global");
    if (scope === "cli") {
      throw new ConfigError("Fixes are not available for scope 'cli'");
    }
    const model = typeof record.model === "string" ? record.model : undefined;
    const path = typeof record.path === "string" ? record.path : undefined;
    const result = await proposeFix({ scope, model, path });
    return json(result);
  } catch (err) {
    if (err instanceof ConfigError) {
      return json({ error: err.message }, { status: 400 });
    }
    const message = err instanceof Error ? err.message : String(err);
    return json({ error: message }, { status: 500 });
  }
}
