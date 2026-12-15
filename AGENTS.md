# Agent Guidelines for opencode-settings-ui

## Project Purpose
This is a SvelteKit web UI for managing OpenCode V2 settings. Settings are read/written to `opencode.jsonc` / `opencode.json` files and `~/.config/opencode/cli.json` (JSONC comments are stripped on write).

## Build/Test/Lint Commands
- `bun run dev` - Start Vite dev server (UI and API routes)
- `bun run build` - Build for production (adapter-node)
- `bun run preview` - Serve the production build
- `bun run check` - Run svelte-check with TypeScript validation
- `bun run check:watch` - Watch mode for type checking
- No test runner configured yet

## Code Style & Conventions
- **TypeScript**: Strict mode enabled, use explicit types
- **Imports**: Relative paths for server code, `$lib/...` aliases for shared code
- **Svelte 5**: Use runes (`$state`, `$derived`, `$effect`) instead of legacy reactive syntax
- **Formatting**: No formatter configured - follow existing style (2-space indent, semicolons)
- **Naming**: camelCase for TS/JS, PascalCase for components
- **Error Handling**: Server functions throw `ConfigError`; API routes return `{ error }` with a 4xx/5xx status; the client wraps failures in `ConfigError`
- **Architecture**: SvelteKit with `@sveltejs/adapter-node`, run with Bun. Config logic lives in `src/lib/server/`, exposed through REST routes in `src/routes/api/`. The client (`src/lib/config-api.ts`, `src/lib/schema.ts`) calls those routes with `fetch`. SSR is disabled (`src/routes/+layout.ts`); API routes still run on the server

## OpenCode Configuration Reference
- **Schema**: `https://opencode.ai/config.json` - V2 schema, fetched and cached to `~/.cache/opencode-settings-ui/config-schema.json`
- **Docs**: https://opencode.ai/v2/docs/config and https://opencode.ai/v2/docs/cli/config
- **Config Locations**:
  - Global: `~/.config/opencode/opencode.jsonc` (fallback `opencode.json`)
  - Project: `opencode.jsonc` or `opencode.json`, plus `.opencode/opencode.jsonc` and `.opencode/opencode.json`, walking from the project dir up to the Git root
  - Custom: Via `OPENCODE_CONFIG` environment variable
  - CLI: `~/.config/opencode/cli.json`
- **Config Merging**: Configs are deep-merged (project overrides global, custom overrides both)
- **Variable Substitution**: `{env:VAR_NAME}` for env vars, `{file:path}` for file contents

## Active Technologies
- TypeScript 5.6+ strict mode, Svelte 5, SvelteKit 2 with adapter-node, Vite 6, Bun (002-advanced-options-editing)
- OpenCode V2 configuration only (no V1 compatibility) (002-advanced-options-editing)

## Recent Changes
- 001-toggle-options: Added boolean option toggles
- 002-advanced-options-editing: Removed the Tauri/Rust backend, ported config logic to TypeScript server modules served by SvelteKit + Bun, added CLI config support
