# OpenCode Settings UI

A local web application for managing OpenCode V2 configuration files. It edits `opencode.jsonc`/`opencode.json` (global, project, custom) and the CLI settings file `~/.config/opencode/cli.json`. Every field shows help taken from the official schema and the V2 docs.

## Technology Stack

- **Frontend**: SvelteKit + Svelte 5 (with runes), TypeScript (strict mode)
- **Backend**: SvelteKit server routes (adapter-node)
- **Runtime**: Bun
- **Build**: Vite

## Development

```bash
# Install dependencies
bun install

# Start development server
bun run dev

# Build for production
bun run build

# Start the production server
bun build/index.js

# Type checking
bun run check
bun run check:watch  # Watch mode
```

## Field reference

The help text comes from `src/lib/reference-config.json` and `src/lib/reference-cli.json`. Regenerate them from the official schema and docs with:

```bash
bun scripts/build-reference.mjs
```

## Development Guidelines

- **Code Standards**: See `AGENTS.md` for detailed coding conventions and build commands
- **Configuration Reference**: https://opencode.ai/v2/docs/config
- **CLI Settings Reference**: https://opencode.ai/v2/docs/cli/config

## Recommended IDE Setup

[VS Code](https://code.visualstudio.com/) + [Svelte](https://marketplace.visualstudio.com/items?itemName=svelte.svelte-vscode)
