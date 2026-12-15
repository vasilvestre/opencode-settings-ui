import { test } from "node:test";
import assert from "node:assert/strict";
import { buildMeta } from "./showcase.mjs";

test("buildMeta takes the first sentence after the title", () => {
  const meta = buildMeta("# Title\n\nFirst sentence. Second sentence.\n");
  assert.equal(meta.description, "First sentence.");
  assert.equal(meta.homepage, "");
  assert.deepEqual(meta.topics, ["opencode", "tauri", "sveltekit", "svelte", "desktop-app"]);
});
