# Agent Guidelines for opencode-settings-ui

## Project Purpose
This is a Tauri-based UI for managing OpenCode settings. Settings are read/written to `opencode.json` files (supports JSON and JSONC formats).

## Build/Test/Lint Commands
- `bun run dev` - Start Vite dev server (port 1420)
- `bun run build` - Build for production
- `bun run check` - Run svelte-check with TypeScript validation
- `bun run check:watch` - Watch mode for type checking
- `bun run tauri dev` - Run Tauri app in development mode
- `bun run tauri build` - Build Tauri app for production
- `cargo test` (in src-tauri/) - Run Rust tests
- No test runner configured yet for frontend

## Code Style & Conventions
- **TypeScript**: Strict mode enabled, use explicit types
- **Imports**: Use `@tauri-apps/api/core` for Tauri commands, relative paths for local files
- **Svelte 5**: Use runes (`$state`, `$derived`, `$effect`) instead of legacy reactive syntax
- **Formatting**: No formatter configured - follow existing style (2-space indent, semicolons)
- **Naming**: camelCase for TS/JS, snake_case for Rust, PascalCase for components
- **Error Handling**: Use try/catch for async Tauri commands, propagate Rust errors with `?`
- **Architecture**: This is a Tauri SPA (SSR disabled), use adapter-static with fallback to index.html
- **Rust Commands**: Define with `#[tauri::command]` macro, register in `invoke_handler`

## OpenCode Configuration Reference
- **Schema**: `https://opencode.ai/config.json` - Use for validation and autocomplete
- **Docs**: https://opencode.ai/docs/config/ - Official configuration documentation
- **Config Locations**: 
  - Global: `~/.config/opencode/opencode.json`
  - Project: `opencode.json` (in project root or Git directory)
  - Custom: Via `OPENCODE_CONFIG` environment variable
- **Config Merging**: Configs are deep-merged (project overrides global, custom overrides both)
- **Key Options**: `theme`, `model`, `small_model`, `provider`, `agent`, `command`, `tools`, `tui`, `keybinds`, `mcp`, `instructions`, `permission`, `formatter`, `share`, `autoupdate`, `disabled_providers`
- **Variable Substitution**: `{env:VAR_NAME}` for env vars, `{file:path}` for file contents

## Active Technologies
- Rust 1.75+ (backend), TypeScript 5.6+ strict mode (frontend) (001-toggle-options)
- File system (`~/.config/opencode/opencode.json`, `./opencode.json`) (001-toggle-options)
- Rust 1.75+ (backend), TypeScript 5.6+ strict mode (frontend) + Tauri 2, Svelte 5, SvelteKit, serde_json (Rust), jsonc-parser v0.23+ with CST feature, reqwest v0.12, tokio v1, dirs v5 (002-advanced-options-editing)

## Recent Changes
- 001-toggle-options: Added Rust 1.75+ (backend), TypeScript 5.6+ strict mode (frontend)
