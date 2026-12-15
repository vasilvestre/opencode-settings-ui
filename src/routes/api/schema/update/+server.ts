import { json } from "@sveltejs/kit";
import { ConfigError } from "$lib/server/error";
import { updateSchema } from "$lib/server/schema";

export async function POST(): Promise<Response> {
  try {
    await updateSchema();
    return json({ ok: true });
  } catch (err) {
    if (err instanceof ConfigError) {
      return json({ error: err.message }, { status: 502 });
    }
    const message = err instanceof Error ? err.message : String(err);
    return json({ error: message }, { status: 500 });
  }
}
