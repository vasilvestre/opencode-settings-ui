import { json } from "@sveltejs/kit";
import { ConfigError } from "$lib/server/error";
import { getSchema } from "$lib/server/schema";

export async function GET(): Promise<Response> {
  try {
    return json(await getSchema());
  } catch (err) {
    if (err instanceof ConfigError) {
      return json({ error: err.message }, { status: 503 });
    }
    const message = err instanceof Error ? err.message : String(err);
    return json({ error: message }, { status: 500 });
  }
}
