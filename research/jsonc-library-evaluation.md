# JSONC Library Evaluation for OpenCode Settings UI

## Executive Summary

**Recommendation: Use `jsonc-parser` with CST feature**

For the OpenCode settings UI use case (reading `opencode.json` files with comments, modifying boolean values, and writing back while preserving all comments and formatting), `jsonc-parser` with the `cst` feature is the clear winner.

---

## Evaluated Options

### 1. jsonc-parser (RECOMMENDED)

**Repository:** https://github.com/dprint/jsonc-parser  
**Version:** 0.27.1  
**Last Updated:** Nov 12, 2025 (actively maintained)  
**Stars:** 51 | **Forks:** 10  
**License:** MIT

#### Capabilities

✅ **Preserves Comments:** YES - Full comment preservation  
✅ **Preserves Formatting:** YES - CST maintains all whitespace and structure  
✅ **Error Reporting:** Excellent - Built by dprint team with production-grade error handling  
✅ **Serde Integration:** YES - Optional `serde` feature for `serde_json::Value` compatibility  
✅ **Maintenance Status:** Actively maintained by dprint organization  

#### Key Features

- **CST (Concrete Syntax Tree):** Provides first-class manipulation API that preserves everything
- **Direct value modification:** Can modify specific values while keeping rest intact
- **Whitespace-aware:** Respects indentation and formatting
- **Comment-aware:** All comments preserved with position information
- **Production-ready:** Used by dprint formatter (proven in production)

#### API Example

```rust
use jsonc_parser::cst::CstRootNode;
use jsonc_parser::ParseOptions;
use jsonc_parser::json;

let json_text = r#"{
  // Enable feature
  "myFeature": false
}"#;

let root = CstRootNode::parse(json_text, &ParseOptions::default())?;
let root_obj = root.object_value_or_set();

// Modify a boolean value
root_obj.get("myFeature")?.set_value(json!(true));

// Output preserves comments and formatting
assert_eq!(root.to_string(), r#"{
  // Enable feature
  "myFeature": true
}"#);
```

#### Integration with Serde

```rust
// Can convert to/from serde_json::Value
root_obj.append("newKey", json!([1, 2, 3]));
```

#### Pros

- **Perfect fit:** CST manipulation is exactly what we need
- **Well-maintained:** Active development, recent updates (Nov 2025)
- **Production-proven:** Used in dprint formatter
- **Comprehensive:** Handles all edge cases (trailing commas, loose property names)
- **Good documentation:** Well-documented API with examples
- **Type-safe:** Strongly-typed API with Rust's safety guarantees

#### Cons

- Requires `cst` feature flag (adds small compile-time overhead)
- Slightly larger dependency tree than simpler options
- Learning curve for CST API (but well-documented)

---

### 2. json_comments

**Repository:** https://github.com/tmccombs/json-comments-rs  
**Version:** 0.2.2  
**Last Updated:** Nov 3, 2023  
**Stars:** 20 | **Forks:** 5  
**License:** Apache-2.0

#### Capabilities

❌ **Preserves Comments:** NO - Strips comments entirely  
❌ **Preserves Formatting:** NO - Comments are removed  
✅ **Error Reporting:** Good - Leverages underlying parser  
✅ **Serde Integration:** YES - Works as preprocessing step  
⚠️ **Maintenance Status:** Low activity (last update Nov 2023)  

#### Approach

This is a **preprocessing library** that strips comments before parsing:

```rust
use json_comments::StripComments;
let stripped = StripComments::new(data.as_bytes());
let v: Value = serde_json::from_reader(stripped)?;
```

#### Pros

- Simple, minimal API
- Works with any JSON parser
- Lightweight dependency

#### Cons

- **Fatal flaw:** Comments are LOST during preprocessing
- Cannot write back with comments preserved
- Not suitable for round-trip editing
- Less active maintenance

**Verdict:** Not suitable for our use case due to comment loss.

---

### 3. momoa

**Repository:** https://github.com/humanwhocodes/momoa  
**Version:** 3.2.5 (Rust port)  
**Stars:** 340 (overall project)  
**License:** Apache-2.0

#### Capabilities

✅ **Preserves Comments:** YES - Full AST with comments  
⚠️ **Preserves Formatting:** Partial - Has position info but unclear serialization support  
✅ **Error Reporting:** Good - Designed for static analysis  
❌ **Serde Integration:** NO - Custom AST structure  
⚠️ **Maintenance Status:** Primary focus is JavaScript version  

#### Approach

Momoa is a "JSON parser suitable for static analysis" with both JavaScript and Rust implementations. Designed for linters/formatters.

#### Pros

- Comprehensive AST with position information
- Designed for tooling (linters, formatters)
- Well-documented format

#### Cons

- **Primary issue:** Rust port is secondary to JavaScript version
- **Documentation gap:** Rust documentation is minimal
- **No clear manipulation API:** Focused on parsing/analysis, not editing
- **No serde integration:** Would require custom serialization
- Overkill for simple value modification

**Verdict:** Designed for static analysis tools, not for simple round-trip editing. Over-engineered for our needs.

---

### 4. fjson

**Repository:** https://github.com/ryanfowler/fjson  
**Version:** 0.3.1  
**Last Updated:** Jan 2023  
**Stars:** 2 | **Forks:** 1  
**License:** MIT

#### Capabilities

❌ **Preserves Comments:** NO - Formatting tool, not editor  
✅ **Preserves Formatting:** YES for formatting, but lossy round-trip  
⚠️ **Error Reporting:** Basic  
✅ **Serde Integration:** YES - Can output standard JSON  
❌ **Maintenance Status:** Minimal activity  

#### Approach

fjson is a **formatting library** for converting JSONC to various formats:

```rust
// Format to pretty JSONC
let output = fjson::to_jsonc(input)?;

// Format to standard JSON (loses comments)
let output = fjson::to_json(input)?;
```

#### Pros

- Can format JSONC nicely
- Multiple output formats
- Works with serde for final deserialization

#### Cons

- **Not designed for editing:** Made for reformatting entire files
- **Comments lost in JSON output:** Can't preserve comments in round-trip
- **Very low adoption:** Only 2 stars, minimal community
- **Stale development:** Last update Jan 2023
- No fine-grained editing API

**Verdict:** Wrong tool for the job - designed for formatting, not editing.

---

### 5. Manual Comment Extraction/Restoration

#### Approach

1. Parse file, extract comments with positions
2. Modify values using standard JSON parser
3. Re-insert comments at original positions

```rust
// Pseudo-code
let (json_clean, comments) = extract_comments(text);
let mut value: Value = serde_json::from_str(&json_clean)?;
// Modify value...
let output = serde_json::to_string_pretty(&value)?;
let final_text = restore_comments(output, comments);
```

#### Pros

- Full control over behavior
- Can use serde_json for parsing
- No external dependencies

#### Cons

- **Complex implementation:** Need to track positions, handle indentation changes
- **Error-prone:** Easy to lose comments or place incorrectly
- **Maintenance burden:** Must handle all edge cases
- **Whitespace changes:** Hard to preserve exact original formatting
- **Reinventing the wheel:** jsonc-parser already solves this

**Verdict:** Not recommended - too complex and error-prone when better solutions exist.

---

## Comparison Matrix

| Feature | jsonc-parser | json_comments | momoa | fjson | Manual |
|---------|--------------|---------------|-------|-------|--------|
| Preserve Comments | ✅ Perfect | ❌ Lost | ✅ Yes | ❌ Lost | ⚠️ Complex |
| Preserve Formatting | ✅ Perfect | ❌ No | ⚠️ Partial | ⚠️ Reformats | ⚠️ Complex |
| Fine-grained Editing | ✅ CST API | ❌ No | ❌ No API | ❌ No | ✅ Custom |
| Serde Integration | ✅ Yes | ✅ Yes | ❌ No | ✅ Yes | ✅ Yes |
| Error Reporting | ✅ Excellent | ✅ Good | ✅ Good | ⚠️ Basic | ⚠️ Custom |
| Maintenance | ✅ Active | ⚠️ Stale | ⚠️ JS-focused | ❌ Stale | N/A |
| Ease of Integration | ✅ Simple | ✅ Simple | ⚠️ Complex | ✅ Simple | ❌ Hard |
| Production Ready | ✅ Yes | ✅ Yes | ⚠️ Maybe | ❌ No | ❌ No |

---

## Recommendation Details

### Why jsonc-parser with CST?

1. **Perfect use case alignment:** CST is designed exactly for our scenario - modify specific values while preserving everything else

2. **Production-proven:** Used by dprint formatter, which processes thousands of files

3. **Active maintenance:** Recent updates (Nov 2025) by dprint organization

4. **Complete feature set:**
   - Comments preserved
   - Formatting preserved
   - Whitespace preserved
   - Trailing commas supported
   - Loose property names supported

5. **Developer-friendly API:**
   ```rust
   let root = CstRootNode::parse(text, &ParseOptions::default())?;
   let obj = root.object_value_or_set();
   obj.get("key")?.set_value(json!(new_value));
   let output = root.to_string();
   ```

6. **Flexible:** Can convert to/from serde_json::Value when needed

### Implementation Plan

```toml
# Cargo.toml
[dependencies]
jsonc-parser = { version = "0.27", features = ["cst", "serde"] }
serde = { version = "1", features = ["derive"] }
serde_json = "1"
```

```rust
// src-tauri/src/lib.rs
use jsonc_parser::cst::CstRootNode;
use jsonc_parser::ParseOptions;
use jsonc_parser::json;

#[tauri::command]
fn toggle_setting(file_path: &str, key: &str) -> Result<(), String> {
    // Read file
    let content = std::fs::read_to_string(file_path)
        .map_err(|e| format!("Failed to read file: {}", e))?;
    
    // Parse with CST
    let root = CstRootNode::parse(&content, &ParseOptions::default())
        .map_err(|e| format!("Failed to parse JSONC: {}", e))?;
    
    let obj = root.object_value_or_set();
    
    // Get current value and toggle
    if let Some(prop) = obj.get(key) {
        if let Some(bool_val) = prop.value().and_then(|v| v.as_bool()) {
            prop.set_value(json!(!bool_val));
        }
    }
    
    // Write back (preserves comments and formatting!)
    std::fs::write(file_path, root.to_string())
        .map_err(|e| format!("Failed to write file: {}", e))?;
    
    Ok(())
}
```

### Alternative Approaches Considered

If jsonc-parser CST proves problematic for some reason:

**Plan B:** Use `json_comments` + custom comment restoration
- More complex but uses simpler library
- Would need to implement comment tracking manually

**Plan C:** Use `serde_json` with custom preprocessor
- Strip comments before parsing
- Track comment positions and content
- Restore after serialization
- Most complex, highest maintenance burden

---

## Conclusion

**jsonc-parser with CST feature is the clear winner** for OpenCode settings UI:

- ✅ Preserves comments and formatting perfectly
- ✅ Simple, intuitive API for value modification
- ✅ Production-ready and actively maintained
- ✅ Integrates well with serde ecosystem
- ✅ Designed exactly for this use case

**Next Steps:**
1. Add jsonc-parser to Cargo.toml with `cst` and `serde` features
2. Implement toggle command using CST API
3. Write tests with various JSONC formats
4. Document any edge cases discovered during testing

---

## References

- jsonc-parser docs: https://docs.rs/jsonc-parser/latest/jsonc_parser/
- jsonc-parser CST: https://docs.rs/jsonc-parser/latest/jsonc_parser/cst/
- dprint GitHub: https://github.com/dprint/jsonc-parser
- OpenCode config schema: https://opencode.ai/config.json
