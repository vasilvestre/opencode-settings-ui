# Agent Guidelines for opencode-settings-ui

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
