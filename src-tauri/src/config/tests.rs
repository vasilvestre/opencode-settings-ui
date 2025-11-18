#[cfg(test)]
mod integration_tests {
    use crate::config::{ConfigManager, ConfigScope};
    use serde_json::json;
    use std::env;
    use std::fs;

    fn setup_test_project() -> tempfile::TempDir {
        let temp_dir = tempfile::tempdir().unwrap();
        // Create a .git directory to mark this as a git root (stops upward traversal)
        fs::create_dir(temp_dir.path().join(".git")).unwrap();
        // Change to temp directory for project-based tests
        env::set_current_dir(temp_dir.path()).unwrap();
        temp_dir
    }

    #[test]
    fn test_load_project_config() {
        let temp_dir = setup_test_project();
        let config_path = temp_dir.path().join("opencode.json");

        // Write project config
        let config = json!({
            "theme": "dark",
            "autoupdate": true
        });
        fs::write(&config_path, serde_json::to_string_pretty(&config).unwrap()).unwrap();

        // Load config
        let manager = ConfigManager::new();
        let result = manager.load_scope(ConfigScope::Project).unwrap();

        assert!(result.is_some());
        assert_eq!(result.unwrap(), config);
    }

    #[test]
    fn test_traverse_to_git_root() {
        let temp_dir = setup_test_project();
        
        // Create config at git root
        let root_config = json!({
            "theme": "dark",
            "autoupdate": true,
            "model": "claude-3",
            "test_root_marker": "git_root_config"
        });
        fs::write(
            temp_dir.path().join("opencode.json"),
            serde_json::to_string_pretty(&root_config).unwrap()
        ).unwrap();

        // Create nested subdirectory (no .git here)
        let subdir = temp_dir.path().join("src").join("components");
        fs::create_dir_all(&subdir).unwrap();
        env::set_current_dir(&subdir).unwrap();

        // Load config from deep in the tree
        let manager = ConfigManager::new();
        let merged = manager.load_merged_config().unwrap();

        // Should find config at git root even from nested directory
        assert_eq!(merged["test_root_marker"], "git_root_config");
        assert_eq!(merged["theme"], "dark");
        assert_eq!(merged["autoupdate"], true);
        assert_eq!(merged["model"], "claude-3");
    }

    #[test]
    fn test_save_config() {
        let temp_dir = setup_test_project();
        let manager = ConfigManager::new();

        let config = json!({
            "theme": "light",
            "model": "claude-3"
        });

        // Save to project scope
        manager.save_scope(ConfigScope::Project, &config).unwrap();

        // Verify file was created
        let config_path = temp_dir.path().join("opencode.json");
        assert!(config_path.exists());

        // Verify contents
        let saved_content = fs::read_to_string(config_path).unwrap();
        let saved_json: serde_json::Value = serde_json::from_str(&saved_content).unwrap();
        assert_eq!(saved_json, config);
    }

    #[test]
    fn test_jsonc_comment_stripping() {
        let temp_dir = setup_test_project();
        let config_path = temp_dir.path().join("opencode.json");

        // Write JSONC with comments
        let jsonc_content = r#"{
            // This is a comment
            "theme": "dark",
            /* Block comment */
            "autoupdate": true,
            "model": "claude-3" // inline comment
        }"#;
        fs::write(&config_path, jsonc_content).unwrap();

        // Load and verify it parses correctly
        let manager = ConfigManager::new();
        let result = manager.load_scope(ConfigScope::Project).unwrap();

        assert!(result.is_some());
        let config = result.unwrap();
        assert_eq!(config["theme"], "dark");
        assert_eq!(config["autoupdate"], true);
        assert_eq!(config["model"], "claude-3");
    }

    #[test]
    fn test_env_variable_resolution() {
        let temp_dir = setup_test_project();
        let config_path = temp_dir.path().join("opencode.json");

        // Set environment variable
        env::set_var("TEST_MODEL_FOR_RESOLUTION", "claude-3");

        // Write config with env variable
        let config = json!({
            "model": "{env:TEST_MODEL_FOR_RESOLUTION}",
            "test_marker": "env_resolution_test"
        });
        fs::write(&config_path, serde_json::to_string_pretty(&config).unwrap()).unwrap();

        // Load and verify resolution
        let manager = ConfigManager::new();
        let merged = manager.load_merged_config().unwrap();

        // Check that our config was loaded and variable was resolved
        assert_eq!(merged["test_marker"], "env_resolution_test");
        assert_eq!(merged["model"], "claude-3");

        env::remove_var("TEST_MODEL_FOR_RESOLUTION");
    }

    #[test]
    fn test_array_replacement_via_custom() {
        let temp_dir = setup_test_project();
        
        // Base config with array
        let base_config = json!({
            "test_array_key": ["base1.md", "base2.md"],
            "test_base_marker": "array_test_base"
        });
        fs::write(
            temp_dir.path().join("opencode.json"),
            serde_json::to_string_pretty(&base_config).unwrap()
        ).unwrap();

        // Create a custom config file with override
        let custom_config_file = temp_dir.path().join("custom-config.json");
        let custom_config = json!({
            "test_array_key": ["custom.md"],
            "test_custom_marker": "array_test_custom"
        });
        fs::write(
            &custom_config_file,
            serde_json::to_string_pretty(&custom_config).unwrap()
        ).unwrap();

        // Set OPENCODE_CONFIG to custom file
        env::set_var("OPENCODE_CONFIG", custom_config_file.to_str().unwrap());

        // Load merged config
        let manager = ConfigManager::new();
        let merged = manager.load_merged_config().unwrap();

        // Verify our configs were loaded
        assert_eq!(merged["test_base_marker"], "array_test_base");
        assert_eq!(merged["test_custom_marker"], "array_test_custom");
        // Arrays should be replaced by custom config
        assert_eq!(merged["test_array_key"], json!(["custom.md"]));

        env::remove_var("OPENCODE_CONFIG");
    }

    #[test]
    fn test_null_override_via_custom() {
        let temp_dir = setup_test_project();
        
        // Base config with test keys
        let base_config = json!({
            "test_null_key": "should_be_nullified",
            "test_model": "claude-3",
            "test_base_marker": "null_test_base"
        });
        fs::write(
            temp_dir.path().join("opencode.json"),
            serde_json::to_string_pretty(&base_config).unwrap()
        ).unwrap();

        // Custom config with null to unset test_null_key
        let custom_config_file = temp_dir.path().join("custom-null-config.json");
        let custom_config = json!({
            "test_null_key": null,
            "test_custom_marker": "null_test_custom"
        });
        fs::write(
            &custom_config_file,
            serde_json::to_string_pretty(&custom_config).unwrap()
        ).unwrap();

        // Set OPENCODE_CONFIG
        env::set_var("OPENCODE_CONFIG", custom_config_file.to_str().unwrap());

        // Load merged config
        let manager = ConfigManager::new();
        let merged = manager.load_merged_config().unwrap();

        // Verify markers
        assert_eq!(merged["test_base_marker"], "null_test_base");
        assert_eq!(merged["test_custom_marker"], "null_test_custom");
        // test_null_key should be null (overridden by custom)
        assert_eq!(merged["test_null_key"], json!(null));
        assert_eq!(merged["test_model"], "claude-3");

        env::remove_var("OPENCODE_CONFIG");
    }
}
