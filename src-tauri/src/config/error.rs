use std::fmt;

/// Configuration error types
#[derive(Debug)]
pub enum ConfigError {
    /// Failed to read config file
    ReadError { path: String, source: std::io::Error },
    
    /// Failed to parse JSON/JSONC
    ParseError { path: String, source: serde_json::Error },
    
    /// Failed to write config file
    WriteError { path: String, source: std::io::Error },
    
    /// Config file not found
    NotFound { scope: String, path: String },
    
    /// Invalid JSON structure
    InvalidFormat { path: String, message: String },
    
    /// Environment variable not found
    EnvVarNotFound { var_name: String },
    
    /// File referenced in {file:path} not found
    FileRefNotFound { path: String },
    
    /// Circular variable reference detected
    CircularReference { chain: Vec<String> },
    
    /// Invalid config scope
    InvalidScope { scope: String },
    
    /// Home directory not found
    HomeNotFound,
    
    /// Git root not found when looking for project config
    GitRootNotFound,
    
    /// Permission denied
    PermissionDenied { path: String },
}

impl fmt::Display for ConfigError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::ReadError { path, source } => {
                write!(f, "Failed to read config file '{}': {}", path, source)
            }
            Self::ParseError { path, source } => {
                write!(f, "Failed to parse config file '{}': {}", path, source)
            }
            Self::WriteError { path, source } => {
                write!(f, "Failed to write config file '{}': {}", path, source)
            }
            Self::NotFound { scope, path } => {
                write!(f, "Config file not found for scope '{}' at '{}'", scope, path)
            }
            Self::InvalidFormat { path, message } => {
                write!(f, "Invalid config format in '{}': {}", path, message)
            }
            Self::EnvVarNotFound { var_name } => {
                write!(f, "Environment variable '{}' not found", var_name)
            }
            Self::FileRefNotFound { path } => {
                write!(f, "File referenced in config not found: '{}'", path)
            }
            Self::CircularReference { chain } => {
                write!(f, "Circular variable reference detected: {}", chain.join(" -> "))
            }
            Self::InvalidScope { scope } => {
                write!(f, "Invalid config scope: '{}'", scope)
            }
            Self::HomeNotFound => {
                write!(f, "Could not determine home directory")
            }
            Self::GitRootNotFound => {
                write!(f, "Could not find git root directory for project config")
            }
            Self::PermissionDenied { path } => {
                write!(f, "Permission denied accessing config file: '{}'", path)
            }
        }
    }
}

impl std::error::Error for ConfigError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::ReadError { source, .. } => Some(source),
            Self::ParseError { source, .. } => Some(source),
            Self::WriteError { source, .. } => Some(source),
            _ => None,
        }
    }
}

// Implement conversion for Tauri IPC
impl serde::Serialize for ConfigError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}
