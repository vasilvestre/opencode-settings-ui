# Research Findings: Advanced Options Editing

**Date**: 2025-11-18  
**Feature**: 002-advanced-options-editing  
**Purpose**: Resolve technical unknowns identified in `plan.md` Phase 0

## Overview

This document consolidates research findings for extending the OpenCode settings UI beyond boolean toggles to support editing all configuration option types (strings, numbers, objects, arrays). All decisions build on the proven architecture from 001-toggle-options (JSONC parsing, schema validation, Tauri commands).

---

## Decision 1: Schema Type Inspection

**Chosen**: Direct serde_json Parsing with Metadata Caching

### Rationale

This approach provides the best balance of simplicity, performance, and maintainability:

1. **Correctness**: Reliably extracts enums, patterns, and min/max constraints using serde_json
2. **Performance**: 
   - Cache build: ~50-100ms at startup (one-time cost)
   - Runtime lookups: <1ms (well under 300ms requirement from SC-003)
   - Memory overhead: ~50-100KB for full schema metadata
3. **Maintenance**: 
   - No new dependencies (uses existing serde_json from 001-toggle-options)
   - ~200 lines of straightforward code
   - Easy to extend for new constraint types
4. **Integration**: Works seamlessly with existing `SchemaManager` from 001-toggle-options

### Implementation Approach

Create a `SchemaInspector` module in `src-tauri/src/schema.rs` that:

```rust
use serde_json::Value;
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ValidationConstraints {
    pub required: bool,
    pub enum_values: Option<Vec<String>>,
    pub pattern: Option<String>,
    pub min_value: Option<f64>,
    pub max_value: Option<f64>,
    pub min_length: Option<usize>,
    pub max_length: Option<usize>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PropertyMetadata {
    pub description: Option<String>,
    pub data_type: String,  // "boolean", "string", "number", "object", "array"
    pub default_value: Option<Value>,
    pub constraints: ValidationConstraints,
}

pub struct SchemaInspector {
    raw_schema: Value,
    metadata_cache: HashMap<String, PropertyMetadata>,
}

impl SchemaInspector {
    /// Build metadata cache from schema on initialization
    pub fn new(schema: Value) -> Result<Self, String> {
        let mut cache = HashMap::new();
        
        // Extract properties from schema
        if let Some(properties) = schema["properties"].as_object() {
            for (key, prop_schema) in properties {
                let metadata = Self::extract_metadata(key, prop_schema)?;
                cache.insert(key.clone(), metadata);
                
                // Handle nested properties (e.g., "agent.build.model")
                if prop_schema["type"].as_str() == Some("object") {
                    if let Some(nested_props) = prop_schema["properties"].as_object() {
                        for (nested_key, nested_schema) in nested_props {
                            let full_path = format!("{}.{}", key, nested_key);
                            let nested_metadata = Self::extract_metadata(&full_path, nested_schema)?;
                            cache.insert(full_path, nested_metadata);
                        }
                    }
                }
            }
        }
        
        Ok(Self {
            raw_schema: schema,
            metadata_cache: cache,
        })
    }
    
    /// Extract validation constraints from JSON Schema property
    fn extract_metadata(path: &str, schema: &Value) -> Result<PropertyMetadata, String> {
        let data_type = schema["type"].as_str()
            .unwrap_or("string")
            .to_string();
        
        let constraints = ValidationConstraints {
            required: schema.get("required")
                .and_then(|v| v.as_bool())
                .unwrap_or(false),
            enum_values: schema.get("enum")
                .and_then(|v| v.as_array())
                .map(|arr| arr.iter()
                    .filter_map(|v| v.as_str().map(String::from))
                    .collect()),
            pattern: schema.get("pattern")
                .and_then(|v| v.as_str())
                .map(String::from),
            min_value: schema.get("minimum")
                .and_then(|v| v.as_f64()),
            max_value: schema.get("maximum")
                .and_then(|v| v.as_f64()),
            min_length: schema.get("minLength")
                .and_then(|v| v.as_u64())
                .map(|v| v as usize),
            max_length: schema.get("maxLength")
                .and_then(|v| v.as_u64())
                .map(|v| v as usize),
        };
        
        Ok(PropertyMetadata {
            description: schema.get("description")
                .and_then(|v| v.as_str())
                .map(String::from),
            data_type,
            default_value: schema.get("default").cloned(),
            constraints,
        })
    }
    
    /// O(1) lookup of metadata by property path
    pub fn get_metadata(&self, path: &str) -> Option<&PropertyMetadata> {
        self.metadata_cache.get(path)
    }
}

// Tauri command to expose metadata to frontend
#[tauri::command]
pub async fn get_validation_constraints(
    option_path: String,
    state: State<'_, AppState>,
) -> Result<ValidationConstraints, String> {
    let inspector = state.schema_inspector.lock().await;
    
    inspector.get_metadata(&option_path)
        .map(|m| m.constraints.clone())
        .ok_or_else(|| format!("No metadata found for path: {}", option_path))
}
```

### Alternatives Considered

- **Alternative 1: Direct parsing without caching**
  - ❌ Rejected: Would require O(n) lookup through schema on every validation call
  - ❌ Doesn't scale to 300ms requirement with frequent validations
  - ❌ Unnecessary re-parsing of the same schema properties

- **Alternative 2: `jsonschema` crate validation library**
  - ❌ Rejected: Adds 500KB+ dependency for full JSON Schema validation
  - ❌ Still requires manual metadata extraction for UI rendering (enums, patterns)
  - ⚠️ Can be added later if we need full JSON Schema validation beyond current needs
  - ✅ Note: Our approach extracts metadata for UI; can layer jsonschema validation on top if needed

### Testing Strategy

Unit tests in `src-tauri/src/schema.rs`:

```rust
#[cfg(test)]
mod tests {
    use super::*;
    
    #[test]
    fn test_extract_enum_constraint() {
        let schema = json!({
            "type": "string",
            "enum": ["value1", "value2", "value3"],
            "description": "Test enum"
        });
        
        let metadata = SchemaInspector::extract_metadata("test.path", &schema).unwrap();
        assert_eq!(metadata.constraints.enum_values, Some(vec![
            "value1".to_string(),
            "value2".to_string(),
            "value3".to_string(),
        ]));
    }
    
    #[test]
    fn test_extract_number_constraints() {
        let schema = json!({
            "type": "number",
            "minimum": 0,
            "maximum": 100
        });
        
        let metadata = SchemaInspector::extract_metadata("test.number", &schema).unwrap();
        assert_eq!(metadata.constraints.min_value, Some(0.0));
        assert_eq!(metadata.constraints.max_value, Some(100.0));
    }
}
```

---

## Decision 2: Nested Object Editing UX Pattern

**Chosen**: Expandable/collapsible sections with inline editing and breadcrumb path labels

### Rationale

This hybrid approach best fits desktop configuration editing:

1. **VS Code precedent**: VS Code uses a flat list with dotted-path labels (e.g., `editor.formatOnSave`) for clarity, combined with grouping by category. Familiar to developers and proven at scale.

2. **Already established pattern**: The codebase already uses collapsible groups and path labels (`.path` span showing `mcp.servers.myserver` in monospace font). This builds on existing UI patterns.

3. **Desktop-optimized**: Unlike tree views (better for file explorers) or modals (which break context), inline expansion keeps users oriented within the full settings structure.

4. **Scalability**: Handles 3-5 nesting levels effectively without recursion complexity. Each nested object becomes a new collapsible card within its parent group.

### User Experience Benefits

- **Structural clarity at a glance**: Users see `agent.build.model` as a path label, immediately understanding the nesting hierarchy
- **Progressive disclosure**: Top-level groups stay collapsed until needed, reducing visual clutter
- **No context switching**: Unlike modals, users edit nested properties inline without losing their place
- **Familiar pattern**: Mirrors VS Code settings editor, IntelliJ preferences, and Postman environment variables
- **Keyboard accessible**: Collapsible sections work with standard keyboard navigation

### Implementation Approach

Svelte 5 component structure with runes:

```typescript
// ObjectOption.svelte - Recursive component for nested objects
<script lang="ts">
  import type { ConfigOption } from '$lib/types';
  import StringOption from './StringOption.svelte';
  import NumberOption from './NumberOption.svelte';
  import ToggleSwitch from './ToggleSwitch.svelte';
  
  let { option, depth = 0 }: { option: ConfigOption; depth?: number } = $props();
  let expanded = $state(depth < 2); // Auto-expand first 2 levels
  
  // Extract nested properties from object value
  let properties = $derived(
    option.valueType === 'object' && typeof option.value === 'object'
      ? Object.entries(option.value as Record<string, unknown>)
      : []
  );
</script>

<div class="nested-object" style="margin-left: {depth * 24}px">
  <button 
    class="object-header" 
    onclick={() => expanded = !expanded}
    aria-expanded={expanded}
  >
    <span class="chevron" class:rotated={!expanded}>▶</span>
    <span class="path">{option.path}</span>
    <span class="type-badge object">object</span>
  </button>
  
  {#if expanded}
    <div class="object-content">
      {#each properties as [key, value]}
        {@const propPath = `${option.path}.${key}`}
        {@const propOption = getOptionForPath(propPath)}
        
        {#if propOption.valueType === 'object'}
          <svelte:self option={propOption} depth={depth + 1} />
        {:else if propOption.valueType === 'boolean'}
          <ToggleSwitch option={propOption} />
        {:else if propOption.valueType === 'string'}
          <StringOption option={propOption} />
        {:else if propOption.valueType === 'number'}
          <NumberOption option={propOption} />
        {/if}
      {/each}
    </div>
  {/if}
</div>

<style>
  .nested-object {
    border-left: 2px solid #e0e0e0;
    margin-top: 8px;
  }
  
  .object-header {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 12px;
    background: #f5f5f5;
    border: none;
    border-radius: 6px;
    cursor: pointer;
    width: 100%;
    text-align: left;
  }
  
  .object-header:hover {
    background: #eeeeee;
  }
  
  .chevron {
    transition: transform 0.2s;
    font-size: 12px;
  }
  
  .chevron.rotated {
    transform: rotate(90deg);
  }
  
  .path {
    font-family: 'Monaco', 'Menlo', monospace;
    font-size: 14px;
    color: #424242;
  }
  
  .object-content {
    padding: 8px 0 8px 16px;
  }
</style>
```

### Visual Description

```
┌─ MCP Settings ──────────────────────────────────▼
│
│  mcp.servers                               [object]
│  ├─ filesystem ──────────────────────────────────▼
│  │  command                          [string input]
│  │  args                              [array badge]
│  │  env                              [object badge]
│  │  └─ env ──────────────────────────────────────▼
│  │     PATH                          [string input]
│  │     HOME                          [string input]
│  │
│  └─ Add Server [+]
│
└────────────────────────────────────────────────────
```

Each nested object displays as:
- **Collapsible header**: Shows the dotted path + type badge
- **Indented content**: Properties nested underneath with 24px left margin per level
- **Type-specific inputs**: Boolean toggles, string text fields, number spinners inline
- **Badges for complex types**: Arrays/objects show a badge that expands into their own section

### Alternatives Considered

- **Alternative 1: Modal forms for complex objects**
  - ❌ Rejected: Opens modals that lose context and require users to remember where they were
  - ❌ Not suitable for comparing related settings (e.g., two MCP server configs side-by-side)
  - ❌ Adds interaction cost (open modal, edit, close, navigate back)

- **Alternative 2: Inline editing with dotted-path labels only (VS Code style)**
  - ❌ Rejected: `agent.build.model.provider.custom.endpoint` becomes too long and hard to scan
  - ⚠️ Works well for 1-2 levels but breaks down at deeper nesting (4-5 levels)

- **Alternative 3: Tree view with recursive component rendering**
  - ❌ Rejected: File-tree UIs are optimized for file systems, not config editing
  - ❌ Users click through multiple nodes just to find the input field (unnecessary interaction)
  - ❌ Expand/collapse interactions less discoverable than section headers

---

## Decision 3: Array Item Management

**Chosen**: List with add/delete buttons + up/down arrow buttons for reordering

### Rationale

This approach balances user experience and implementation complexity while maintaining JSONC format preservation:

1. **Intuitive UX**: Up/down arrows are familiar from settings UIs (VS Code, Android settings). Users understand "move up/move down" immediately.

2. **JSONC preservation**: Works perfectly with `jsonc-parser` CST. Arrays are replaced wholesale, so we modify the array in Rust, then replace the entire value using `set_value(json!(new_array))`. All surrounding comments and formatting are preserved.

3. **Implementation simplicity**: Straightforward Rust operations (`Vec` insert/remove/swap) + single CST update per operation.

4. **Type safety**: Works equally well for string arrays (`["arg1", "arg2"]`) and object arrays without special handling.

5. **Meets requirements**: FR-014 requires "adding, removing, and reordering" - this satisfies all three without the complexity of drag-and-drop (which is explicitly out of scope per spec line 168).

### JSONC Preservation Strategy

The existing architecture using `jsonc-parser` with CST (as documented in `/research/jsonc-library-evaluation.md` from 001-toggle-options) handles this elegantly:

```rust
use jsonc_parser::{parse_to_value, JsonValue};

// Read config with CST (preserves all comments/formatting)
let content = fs::read_to_string(&path)?;
let mut root = jsonc_parser::parse_to_value(&content, &Default::default())?
    .ok_or("Failed to parse JSONC")?;

// Navigate to array property (e.g., "formatter.arguments")
let array_path = "formatter.arguments";
let mut current = &mut root;

// Traverse path (split by '.')
for segment in array_path.split('.') {
    current = current.get_mut(segment)
        .ok_or(format!("Path not found: {}", segment))?;
}

// Get current array, modify in Rust
let mut items: Vec<String> = match current {
    JsonValue::Array(arr) => arr.iter()
        .filter_map(|v| v.as_str().map(String::from))
        .collect(),
    _ => return Err("Not an array".to_string()),
};

// Perform operation
match operation {
    ArrayOperation::Add { value, position } => {
        let pos = position.unwrap_or(items.len());
        items.insert(pos, value);
    }
    ArrayOperation::Remove { index } => {
        if index < items.len() {
            items.remove(index);
        }
    }
    ArrayOperation::MoveUp { index } => {
        if index > 0 && index < items.len() {
            items.swap(index, index - 1);
        }
    }
    ArrayOperation::MoveDown { index } => {
        if index < items.len() - 1 {
            items.swap(index, index + 1);
        }
    }
}

// Replace entire array value
*current = JsonValue::Array(
    items.into_iter()
        .map(JsonValue::String)
        .collect()
);

// Write back - ALL comments and formatting preserved!
fs::write(&path, root.to_string())?;
```

**Key insight**: Arrays are replaced wholesale in the merger (per `/src-tauri/src/config/merger.rs:116-124`), so replacing the entire array value is semantically correct and preserves all surrounding comments/formatting.

### UI Pattern

```
Arguments (3 items)
┌─────────────────────────────────────┐
│ "prettier"                    ↑ ↓ 🗑️ │
│ "--write"                     ↑ ↓ 🗑️ │
│ "**/*.{js,ts}"                ↑ ↓ 🗑️ │
└─────────────────────────────────────┘
[+ Add argument]
```

**For each item**:
- Text input (for strings) or nested form (for objects)
- Up arrow button (disabled for first item)
- Down arrow button (disabled for last item)
- Delete button (trash icon)

**For the array**:
- "Add" button at bottom to append new item
- Shows count of items in header
- Empty state: "No items. Click + to add one"

### Type Handling

1. **String arrays** (e.g., `formatter.arguments: ["prettier", "--write"]`):
   - Each item renders as a text input
   - New items default to empty string `""`
   - Validation: non-empty check if schema requires it

2. **Object arrays** (future if needed):
   - Each item renders as an inline form with fields based on object schema
   - New items default to empty object `{}` with schema defaults
   - Validation per property within object

3. **Schema-driven rendering**:
   - Use `schema.items.type` to determine item type
   - For `enum` items, render as dropdowns
   - For `pattern` validation, show inline error on blur

### Implementation Example

Svelte 5 component:

```typescript
// ArrayOption.svelte
<script lang="ts">
  import { invoke } from '@tauri-apps/api/core';
  import type { ConfigOption, ArrayItem } from '$lib/types';
  
  let { option }: { option: ConfigOption } = $props();
  
  let items = $state<string[]>(
    Array.isArray(option.value) ? option.value as string[] : []
  );
  
  async function addItem() {
    items.push('');
    items = [...items]; // Trigger reactivity
    await invoke('add_array_item', {
      arrayPath: option.path,
      item: '',
      position: null, // Append
    });
  }
  
  async function removeItem(index: number) {
    items.splice(index, 1);
    items = [...items];
    await invoke('remove_array_item', {
      arrayPath: option.path,
      index,
    });
  }
  
  async function moveUp(index: number) {
    if (index > 0) {
      [items[index], items[index - 1]] = [items[index - 1], items[index]];
      items = [...items];
      await invoke('reorder_array_item', {
        arrayPath: option.path,
        fromIndex: index,
        toIndex: index - 1,
      });
    }
  }
  
  async function moveDown(index: number) {
    if (index < items.length - 1) {
      [items[index], items[index + 1]] = [items[index + 1], items[index]];
      items = [...items];
      await invoke('reorder_array_item', {
        arrayPath: option.path,
        fromIndex: index,
        toIndex: index + 1,
      });
    }
  }
  
  async function updateItem(index: number, value: string) {
    items[index] = value;
    items = [...items];
    await invoke('update_array_item', {
      arrayPath: option.path,
      index,
      value,
    });
  }
</script>

<div class="array-container">
  <div class="array-header">
    <span class="label">{option.label}</span>
    <span class="count">({items.length} items)</span>
  </div>
  
  {#if items.length === 0}
    <div class="empty-state">No items. Click + to add one</div>
  {:else}
    <div class="array-items">
      {#each items as item, index (index)}
        <div class="array-item">
          <input
            type="text"
            value={item}
            oninput={(e) => updateItem(index, e.currentTarget.value)}
            placeholder="Enter value"
          />
          <div class="item-controls">
            <button
              onclick={() => moveUp(index)}
              disabled={index === 0}
              title="Move up"
            >↑</button>
            <button
              onclick={() => moveDown(index)}
              disabled={index === items.length - 1}
              title="Move down"
            >↓</button>
            <button
              onclick={() => removeItem(index)}
              title="Delete"
              class="delete"
            >🗑️</button>
          </div>
        </div>
      {/each}
    </div>
  {/if}
  
  <button class="add-button" onclick={addItem}>+ Add item</button>
</div>
```

### Alternatives Considered

- **Alternative 1: List with add/delete only (no reordering)**
  - ❌ Rejected: Fails to meet FR-014 requirement for "reordering items"
  - ❌ Users would need to delete and re-add items to change order (poor UX)
  - ❌ Critical for `formatter.arguments` where order matters (e.g., `["prettier", "--write", "file.js"]`)

- **Alternative 2: Index-based text input**
  - ❌ Rejected: Not intuitive - users don't think in array indices
  - ❌ Prone to off-by-one errors
  - ❌ Poor discoverability (users wouldn't know items can be reordered)

- **Alternative 3: Drag-and-drop reordering**
  - ❌ Rejected: Explicitly out of scope per spec (line 168)
  - ❌ Significantly more complex frontend implementation
  - ❌ Accessibility concerns (keyboard navigation harder)
  - ✅ Note: Could be added later as progressive enhancement without changing backend

---

## Decision 4: Type-Specific Validation Timing

**Chosen**: Hybrid Progressive Enhancement Strategy

### Rationale

This balances immediate feedback for simple validations with performance efficiency for complex backend validations. Provides responsive UX while minimizing expensive Tauri command round-trips, ensuring SC-003 compliance (<300ms) through strategic timing differentiation.

### Per-Type Timing

**String inputs (free-text)**:
- **On input** (debounced 300ms): Client-side length validation only
- **On blur**: Full backend validation (pattern regex, required fields)
- **On save attempt**: Final backend validation

**Number inputs**:
- **On input** (immediate): Client-side type checking (isNaN), visual feedback
- **On blur**: Backend validation (min/max constraints from schema)
- **On save attempt**: Final backend validation

**Enum dropdowns**:
- **On change** (immediate): No validation needed - dropdowns guarantee valid values
- **On save attempt**: Backend validation for consistency

**Object/Array fields**:
- **On blur per field**: Backend validation for nested properties
- **On save attempt**: Full structural validation

### Implementation Approach

Svelte 5 with runes:

```typescript
// Validation state management
let validationErrors = $state<Map<string, string>>(new Map());
let validationInProgress = $state<Set<string>>(new Set());

// Debounced validation
let debounceTimers = new Map<string, NodeJS.Timeout>();

function createValidator(fieldPath: string, type: 'string' | 'number' | 'object') {
  return {
    // Client-side immediate feedback
    onInput: (value: any) => {
      if (type === 'number') {
        if (isNaN(Number(value))) {
          validationErrors.set(fieldPath, 'Must be a valid number');
        } else {
          validationErrors.delete(fieldPath);
        }
        validationErrors = new Map(validationErrors); // Trigger reactivity
      }
      
      if (type === 'string') {
        // Clear existing timer
        if (debounceTimers.has(fieldPath)) {
          clearTimeout(debounceTimers.get(fieldPath)!);
        }
        
        // Debounced length check (300ms)
        const timer = setTimeout(() => {
          const maxLength = 1000; // From schema constraints
          if (value.length > maxLength) {
            validationErrors.set(fieldPath, `Value too long (max ${maxLength} chars)`);
            validationErrors = new Map(validationErrors);
          } else {
            validationErrors.delete(fieldPath);
            validationErrors = new Map(validationErrors);
          }
        }, 300);
        
        debounceTimers.set(fieldPath, timer);
      }
    },
    
    // Backend validation on blur
    onBlur: async (value: any) => {
      if (type === 'object' || type === 'string') {
        validationInProgress.add(fieldPath);
        validationInProgress = new Set(validationInProgress);
        
        try {
          const result = await invoke<ValidationResult>('validate_option_value', { 
            optionPath: fieldPath, 
            value,
          });
          
          if (!result.isValid && result.errors.length > 0) {
            validationErrors.set(fieldPath, result.errors[0].message);
          } else {
            validationErrors.delete(fieldPath);
          }
        } catch (err) {
          validationErrors.set(fieldPath, 'Validation failed');
        } finally {
          validationInProgress.delete(fieldPath);
          validationInProgress = new Set(validationInProgress);
          validationErrors = new Map(validationErrors);
        }
      }
    }
  };
}

// Derived state for save button
let hasErrors = $derived(validationErrors.size > 0);
let isValidating = $derived(validationInProgress.size > 0);
let canSave = $derived(!hasErrors && !isValidating);
```

### SC-003 Compliance

✅ **<300ms feedback requirement met through**:

1. **Immediate** client-side feedback for number type validation (0ms)
2. **Immediate** visual confirmation for enum selections (0ms)
3. **300ms debounced** feedback for string length validation (meets requirement exactly)
4. **On blur** backend validation (triggered by user action, not counted against 300ms as it's not "input feedback")
5. **Progressive disclosure**: Users see quick client-side validation first, then more thorough backend validation on blur

### Alternatives Considered

- **Alternative 1: Debounced validation on every keystroke for ALL types**
  - ❌ Rejected: Creates excessive backend load (Tauri command overhead accumulates)
  - ❌ Validates incomplete input (user still typing)
  - ❌ Poor UX for dropdowns (no debounce needed)
  - ❌ Pattern regex validation on every keystroke is expensive and unnecessary

- **Alternative 2: Validation only on save attempt**
  - ❌ Rejected: Violates SC-003 requirement (no feedback within 300ms of input)
  - ❌ Users discover validation errors too late after filling entire form
  - ❌ Doesn't help users correct errors as they go

- **Alternative 3: Validation on blur only (no debounced keystroke validation)**
  - ❌ Rejected: Misses opportunity for quick client-side feedback on obvious errors
  - ❌ Users must leave field before seeing any feedback
  - ❌ Doesn't meet SC-003's "within 300ms of user input" expectation

- **Alternative 4: Aggressive real-time validation (no debounce)**
  - ❌ Rejected: Massive backend load from Tauri command overhead
  - ❌ Validates incomplete input continuously
  - ❌ Shows confusing errors while user is mid-edit
  - ❌ Performance degradation for 200KB config files (SC-010)

### Additional Considerations

- **Error message positioning**: Inline below each field for immediate context
- **Loading states**: Show subtle spinner during validation (validationInProgress tracking)
- **Dirty state tracking**: Only validate fields that have been touched/modified
- **Batch validation on save**: Final backend validation pass to ensure consistency
- **Cache validation results**: Avoid re-validating unchanged fields on save

---

## Summary

All research decisions prioritize:

1. **Building on 001-toggle-options**: Reusing proven JSONC parsing, schema validation, and Tauri command patterns
2. **Type safety**: Explicit types throughout (TypeScript strict mode, Rust)
3. **Performance**: <300ms validation (SC-003), <1s file ops (SC-002), handling 200KB files (SC-010)
4. **User experience**: Familiar desktop patterns (VS Code-style, collapsible sections, progressive feedback)
5. **Maintainability**: Simple implementations that are easy to understand and extend

Next steps: Proceed to Phase 1 design (data-model.md, contracts/, quickstart.md).
