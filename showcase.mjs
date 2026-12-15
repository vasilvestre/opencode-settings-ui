// Keep this repository's GitHub metadata in step with its README.
// The showcase-repo workflow runs this script before applying description, homepage and topics.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = dirname(fileURLToPath(import.meta.url));
const TOPICS = ["opencode", "tauri", "sveltekit", "svelte", "desktop-app"];

// buildMeta reads the first sentence of the README's opening paragraph.
export function buildMeta(readme) {
  const paragraph = readme
    .split(/\n\s*\n/)
    .slice(1)
    .map((part) => part.trim())
    .find((part) => part && !part.startsWith("#")) || "";
  const flat = paragraph.replace(/\s+/g, " ");
  return {
    description: flat.split(/(?<=\.)\s/)[0] || flat,
    homepage: "",
    topics: [...TOPICS],
  };
}

function main() {
  const meta = buildMeta(readFileSync(join(ROOT, "README.md"), "utf8"));
  if (process.argv.includes("--meta")) {
    process.stdout.write(JSON.stringify(meta) + "\n");
    return;
  }
  console.log("showcase: nothing to sync");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
