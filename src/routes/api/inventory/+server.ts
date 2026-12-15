import { json } from "@sveltejs/kit";
import { ConfigError } from "$lib/server/error";
import { parseScope } from "$lib/server/loader";
import { loadConfigScope, getConfigPath } from "$lib/server/operations";
import { buildInventory } from "$lib/server/inventory";

export async function GET({ url }: { url: URL }): Promise<Response> {
  try {
    const scope = parseScope(url.searchParams.get("scope") ?? "global");
    if (scope === "cli") {
      throw new ConfigError("Inventory is not available for scope 'cli'");
    }
    const config = loadConfigScope(scope) ?? {};
    const configPath = getConfigPath(scope);
    const packagesParam = url.searchParams.get("packages");
    const includePackages = packagesParam === "1" || packagesParam === "true";
    const inventory = await buildInventory({ config, configPath, scope, includePackages });
    return json({ inventory });
  } catch (err) {
    if (err instanceof ConfigError) {
      return json({ error: err.message }, { status: 400 });
    }
    const message = err instanceof Error ? err.message : String(err);
    return json({ error: message }, { status: 500 });
  }
}
