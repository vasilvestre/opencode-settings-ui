import { json } from "@sveltejs/kit";
import { listModels } from "$lib/server/analyze";

export async function GET(): Promise<Response> {
  const result = await listModels();
  return json(result);
}
