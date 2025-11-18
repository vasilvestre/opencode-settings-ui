# OpenCode Settings UI

A Tauri-based desktop application for managing OpenCode configuration files. Provides a graphical interface for reading and editing `opencode.json` files with full JSONC support, schema validation, and configuration merging.

## Technology Stack

- **Frontend**: SvelteKit + Svelte 5 (with runes), TypeScript (strict mode)
- **Backend**: Rust + Tauri 2
- **Runtime**: Bun
- **Build**: Vite

## Development

```bash
# Install dependencies
bun install

# Start development server (Vite only)
bun run dev

# Start Tauri app in development mode
bun run tauri dev

# Build for production
bun run tauri build

# Type checking
bun run check
bun run check:watch  # Watch mode

# Run Rust tests
cd src-tauri && cargo test
```

## Development Guidelines

- **Code Standards**: See `AGENTS.md` for detailed coding conventions and build commands
- **Project Constitution**: See `.specify/memory/constitution.md` for core architectural principles and governance
- **Configuration Reference**: https://opencode.ai/docs/config/

## Recommended IDE Setup

[VS Code](https://code.visualstudio.com/) + [Svelte](https://marketplace.visualstudio.com/items?itemName=svelte.svelte-vscode) + [Tauri](https://marketplace.visualstudio.com/items?itemName=tauri-apps.tauri-vscode) + [rust-analyzer](https://marketplace.visualstudio.com/items?itemName=rust-lang.rust-analyzer)
