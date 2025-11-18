# OpenCode Configuration Merging Implementation

A complete, production-ready Rust implementation of OpenCode's configuration merging strategy for the Tauri-based settings UI.

## Overview

This implementation replicates OpenCode's configuration system with proper error handling, comprehensive tests, and a clean API surface for the frontend.

## Architecture

### Modules

```
src-tauri/src/config/
├── mod.rs          # Public API and ConfigManager
├── error.rs        # Comprehensive error types
├── loader.rs       # Config file loading and JSONC parsing
├── merger.rs       # Deep merge algorithm
├── resolver.rs     # Variable substitution ({env:VAR}, {file:path})
└── tests.rs        # Integration tests
```

### Key Components

1. **ConfigManager** - Main entry point, coordinates all operations
2. **ConfigLoader** - Loads configs from filesystem, handles JSONC
3. **ConfigMerger** - Deep merge algorithm matching OpenCode's behavior
4. **VariableResolver** - Resolves environment variables and file references

## Configuration Merging Behavior

### Precedence Order (lowest to highest)

1. Global (`~/.config/opencode/opencode.json`)
2. Project (traverses from current dir to git root, looking for `opencode.json` or `opencode.jsonc`)
3. Custom (`OPENCODE_CONFIG` environment variable)

**Later configs override earlier ones for conflicting keys.**

### Merge Strategy: Deep Merge

```rust
// Example:
let global = { "theme": "dark", "autoupdate": true };
let project = { "model": "gpt-4", "provider": { "openai": { "api_key": "xyz" } } };

// Result:
{
  "theme": "dark",
  "autoupdate": true,
  "model": "gpt-4",
  "provider": {
    "openai": {
      "api_key": "xyz"
    }
  }
}
```

**Key behaviors:**
- ✅ Nested objects are recursively merged
- ⚠️ **Arrays are REPLACED, not concatenated**
- ✅ **Null values explicitly override** (allows unsetting values)
- ✅ Primitives are replaced

### Array Handling Example

```json
// Global config
{ "instructions": ["global1.md", "global2.md"] }

// Project config
{ "instructions": ["project.md"] }

// Merged result (project replaces global)
{ "instructions": ["project.md"] }
```

**Why?** This matches OpenCode's behavior and simplifies mental model. To append to arrays, read existing config first and manually concatenate before saving.

### Null Override Example

```json
// Global config
{ "theme": "dark", "model": "claude-3" }

// Project config
{ "theme": null }

// Merged result (null unsets theme)
{ "theme": null, "model": "claude-3" }
```

**Use case:** Explicitly unset a global config value in a project-specific config.

## Tauri Commands

### Frontend API

```typescript
import { ConfigAPI } from '$lib/config-api';

// Load merged config
const config = await ConfigAPI.loadMergedConfig();

// Load specific scope
const globalConfig = await ConfigAPI.loadScope('global');
const projectConfig = await ConfigAPI.loadScope('project');

// Save to scope
await ConfigAPI.saveScope('project', {
  model: 'gpt-4',
  theme: 'dark'
});

// Get all sources (for UI visualization)
const sources = await ConfigAPI.getSources();
// [
//   { scope: 'global', path: '/home/user/.config/opencode/opencode.json', content: {...} },
//   { scope: 'project', path: '/path/to/project/opencode.json', content: {...} }
// ]

// Get path for a scope
const globalPath = await ConfigAPI.getPath('global');

// Check if config exists
const hasProject = await ConfigAPI.exists('project');
```

## Variable Substitution

### Environment Variables

```json
{
  "model": "{env:OPENCODE_MODEL}",
  "provider": {
    "anthropic": {
      "api_key": "{env:ANTHROPIC_API_KEY}"
    }
  }
}
```

### File References

```json
{
  "instructions": [
    "{file:~/.config/opencode/instructions/base.md}",
    "{file:./project-rules.md}"
  ]
}
```

**Note:** Variables are resolved AFTER merging, so you can use them in any config file.

## Error Handling

All operations return `Result` types with comprehensive error messages:

```rust
pub enum ConfigError {
    ReadError { path: String, source: std::io::Error },
    ParseError { path: String, source: serde_json::Error },
    WriteError { path: String, source: std::io::Error },
    NotFound { scope: String, path: String },
    InvalidFormat { path: String, message: String },
    EnvVarNotFound { var_name: String },
    FileRefNotFound { path: String },
    CircularReference { chain: Vec<String> },
    InvalidScope { scope: String },
    HomeNotFound,
    GitRootNotFound,
    PermissionDenied { path: String },
}
```

Errors are serialized to strings for Tauri IPC and can be displayed to users.

## JSONC Support

Full support for JSON with Comments:

```jsonc
{
  // Single-line comment
  "theme": "dark",
  
  /* Multi-line
     comment */
  "model": "claude-3",
  
  "provider": {
    "anthropic": { "api_key": "xyz" } // inline comment
  }
}
```

## Testing

Comprehensive test suite covering:

- ✅ Loading configs from different scopes
- ✅ Deep merge behavior
- ✅ Array replacement
- ✅ Null overrides
- ✅ JSONC comment stripping
- ✅ Environment variable resolution
- ✅ File reference resolution
- ✅ Saving configs
- ✅ Error cases

Run tests:
```bash
cd src-tauri
cargo test
```

## Performance Considerations

1. **Singleton Pattern**: `ConfigManager` is initialized once and reused
2. **Lazy Loading**: Configs are only loaded when requested
3. **No Unnecessary Cloning**: Uses references where possible
4. **Efficient JSONC Parsing**: Single-pass comment stripping

## Type Safety

All operations are strongly typed with Rust's type system:

- Config values are `serde_json::Value` (validated as objects)
- Paths are `PathBuf` (cross-platform)
- Scopes are enums (compile-time checked)
- Errors are explicit (no panics)

## Future Enhancements

Potential improvements:

1. **Config Validation**: Validate against JSON schema
2. **Config Watching**: Watch for file changes and reload
3. **Config Diffing**: Show what changed between configs
4. **Config Backup**: Automatic backups before saves
5. **Config Migration**: Handle version upgrades
6. **Config Linting**: Warn about deprecated/unknown keys

## Why Rust Backend?

✅ **Single Source of Truth** - Merge logic in one place  
✅ **Type Safety** - Compile-time guarantees  
✅ **Performance** - Fast file I/O and JSON parsing  
✅ **Security** - Sensitive values stay in backend  
✅ **Tauri Best Practices** - System operations in Rust, UI in frontend

## Comparison to OpenCode

This implementation closely mirrors OpenCode's behavior:

- ✅ Same precedence order
- ✅ Deep merge via `mereda.mergeDeep` equivalent
- ✅ Arrays replaced, not concatenated
- ✅ Null values override
- ✅ Variable substitution ({env:VAR}, {file:path})
- ✅ JSONC support
- ✅ Git root detection

**Differences:**
- More comprehensive error handling
- Explicit test coverage
- Simplified API surface for UI needs
- No support for `OPENCODE_CONFIG_CONTENT` (not needed for UI)

## License

Same as parent project.
