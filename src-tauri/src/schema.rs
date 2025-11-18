use serde_json::Value;
use std::fs;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::RwLock;

// Schema bundled at build time
const BUNDLED_SCHEMA: &str = include_str!(concat!(env!("OUT_DIR"), "/config-schema.json"));

/// Manages the OpenCode configuration schema with bundled fallback and background updates
pub struct SchemaManager {
    /// Current in-memory schema (either bundled, cached, or updated)
    current: Arc<RwLock<Value>>,
    /// Path to the cache file on disk
    cache_path: PathBuf,
}

impl SchemaManager {
    /// Create a new SchemaManager
    /// 
    /// Loads the initial schema from cache if available, otherwise uses bundled schema
    pub fn new() -> Self {
        let cache_dir = dirs::cache_dir()
            .unwrap_or_else(|| PathBuf::from("."))
            .join("opencode-settings-ui");
        
        // Ensure cache directory exists
        fs::create_dir_all(&cache_dir).ok();

        let cache_path = cache_dir.join("config-schema.json");
        
        // Load initial schema (prefer cached over bundled)
        let initial = Self::load_initial_schema(&cache_path);

        Self {
            current: Arc::new(RwLock::new(initial)),
            cache_path,
        }
    }

    /// Load initial schema from cache or fallback to bundled
    fn load_initial_schema(cache_path: &PathBuf) -> Value {
        // Try to read from cache first
        fs::read_to_string(cache_path)
            .ok()
            .and_then(|content| {
                serde_json::from_str(&content)
                    .map_err(|e| {
                        eprintln!("Failed to parse cached schema: {}", e);
                        e
                    })
                    .ok()
            })
            .unwrap_or_else(|| {
                // Fall back to bundled schema
                serde_json::from_str(BUNDLED_SCHEMA)
                    .expect("Bundled schema is invalid - this is a build error")
            })
    }

    /// Get the current schema (fast, in-memory)
    pub async fn get_schema(&self) -> Value {
        self.current.read().await.clone()
    }

    /// Trigger a background schema update from opencode.ai
    /// 
    /// This is non-blocking and updates the schema asynchronously
    /// If the update fails, the current schema remains unchanged
    pub async fn update_schema_background(&self) {
        let cache_path = self.cache_path.clone();
        let current = self.current.clone();

        tokio::spawn(async move {
            match fetch_schema_from_url().await {
                Ok(new_schema) => {
                    // Update in-memory cache
                    *current.write().await = new_schema.clone();

                    // Persist to disk
                    if let Ok(content) = serde_json::to_string_pretty(&new_schema) {
                        if let Err(e) = fs::write(&cache_path, content) {
                            eprintln!("Failed to write schema cache: {}", e);
                        }
                    }
                }
                Err(e) => {
                    eprintln!("Schema update failed: {}", e);
                    // Not a critical error - we continue with existing schema
                }
            }
        });
    }
}

/// Fetch the latest schema from opencode.ai
async fn fetch_schema_from_url() -> Result<Value, Box<dyn std::error::Error + Send + Sync>> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .build()?;

    let response = client
        .get("https://opencode.ai/config.json")
        .send()
        .await?;

    Ok(response.json().await?)
}

/// Tauri command to get the configuration schema
#[tauri::command]
pub async fn get_config_schema(state: tauri::State<'_, SchemaManager>) -> Result<Value, String> {
    Ok(state.get_schema().await)
}

/// Tauri command to manually trigger a schema update
#[tauri::command]
pub async fn update_config_schema(
    state: tauri::State<'_, SchemaManager>,
) -> Result<(), String> {
    state.update_schema_background().await;
    Ok(())
}
