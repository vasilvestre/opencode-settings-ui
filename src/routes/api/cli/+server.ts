import { json } from "@sveltejs/kit";
import { ConfigError } from "$lib/server/error";
import { loadCliConfig, saveCliConfig } from "$lib/server/operations";

function errorResponse(err: unknown): Response {
  if (err instanceof ConfigError) {
    return json({ error: err.message }, { status: 400 });
  }
  const message = err instanceof Error ? err.message : String(err);
  return json({ error: message }, { status: 500 });
}

export function GET(): Response {
  try {
    return json(loadCliConfig());
  } catch (err) {
    return errorResponse(err);
  }
}

export async function PUT({ request }: { request: Request }): Promise<Response> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(await request.text());
  } catch {
    return json({ error: "Request body must be valid JSON" }, { status: 400 });
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed) || !("content" in parsed)) {
    return json({ error: "Request body must be { content: object }" }, { status: 400 });
  }
  const { content } = parsed as { content: unknown };
  if (typeof content !== "object" || content === null || Array.isArray(content)) {
    return json({ error: "content must be a JSON object" }, { status: 400 });
  }
  try {
    saveCliConfig(content);
    return json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
