/**
 * Schema Definitions for Generic CRUD Editor
 * 
 * Defines field schemas for different OpenCode configuration parent types.
 * Each schema describes the structure and validation rules for configuration items.
 */

export interface FieldSchema {
  key: string;
  label: string;
  type: 'string' | 'number' | 'boolean' | 'array' | 'object' | 'enum' | 'stringArray' | 'keyValuePairs';
  description?: string;
  required?: boolean;
  defaultValue?: unknown;
  placeholder?: string;
  enumValues?: string[];
  min?: number;
  max?: number;
  pattern?: string;
}

// Agent Configuration Schema
export const agentSchema: FieldSchema[] = [
  {
    key: 'model',
    label: 'Model',
    type: 'string',
    description: 'Model to use for this agent (e.g., anthropic/claude-3)',
    placeholder: 'provider/model-name'
  },
  {
    key: 'temperature',
    label: 'Temperature',
    type: 'number',
    description: 'Controls randomness in responses (0.0-2.0)',
    min: 0,
    max: 2,
    defaultValue: 1.0
  },
  {
    key: 'top_p',
    label: 'Top P',
    type: 'number',
    description: 'Nucleus sampling parameter (0.0-1.0)',
    min: 0,
    max: 1,
    defaultValue: 1.0
  },
  {
    key: 'prompt',
    label: 'System Prompt',
    type: 'string',
    description: 'Custom system prompt for this agent',
    placeholder: 'You are a helpful assistant specialized in...'
  },
  {
    key: 'description',
    label: 'Description',
    type: 'string',
    description: 'Description of when to use this agent',
    placeholder: 'Use this agent for...'
  },
  {
    key: 'mode',
    label: 'Mode',
    type: 'enum',
    description: 'When this agent can be invoked',
    enumValues: ['subagent', 'primary', 'all'],
    defaultValue: 'all'
  },
  {
    key: 'color',
    label: 'Color',
    type: 'string',
    description: 'Hex color code for the agent (e.g., #FF5733)',
    placeholder: '#FF5733',
    pattern: '^#[0-9a-fA-F]{6}$'
  },
  {
    key: 'disable',
    label: 'Disabled',
    type: 'boolean',
    description: 'Disable this agent',
    defaultValue: false
  },
  {
    key: 'tools',
    label: 'Tools',
    type: 'keyValuePairs',
    description: 'Tool permissions (tool_name: true/false)'
  }
];

// Provider Configuration Schema
export const providerSchema: FieldSchema[] = [
  {
    key: 'api',
    label: 'API Endpoint',
    type: 'string',
    description: 'Custom API endpoint URL',
    placeholder: 'https://api.example.com/v1'
  },
  {
    key: 'name',
    label: 'Display Name',
    type: 'string',
    description: 'Human-readable name for the provider',
    placeholder: 'My Custom Provider'
  },
  {
    key: 'id',
    label: 'Provider ID',
    type: 'string',
    description: 'Unique identifier for the provider',
    placeholder: 'my-provider'
  },
  {
    key: 'env',
    label: 'Environment Variables',
    type: 'stringArray',
    description: 'Required environment variables (e.g., API_KEY)',
  },
  {
    key: 'npm',
    label: 'NPM Package',
    type: 'string',
    description: 'NPM package to load as provider',
    placeholder: '@provider/package-name'
  },
  {
    key: 'models',
    label: 'Models',
    type: 'object',
    description: 'Model configurations'
  }
];

// Permission Configuration Schema
export const permissionSchema: FieldSchema[] = [
  {
    key: 'edit',
    label: 'Edit Permission',
    type: 'enum',
    description: 'Allow agent to edit files',
    enumValues: ['ask', 'allow', 'deny'],
    defaultValue: 'ask',
    required: false
  },
  {
    key: 'bash',
    label: 'Bash Permission',
    type: 'enum',
    description: 'Allow agent to execute bash commands',
    enumValues: ['ask', 'allow', 'deny'],
    defaultValue: 'ask',
    required: false
  },
  {
    key: 'webfetch',
    label: 'Webfetch Permission',
    type: 'enum',
    description: 'Allow agent to fetch web content',
    enumValues: ['ask', 'allow', 'deny'],
    defaultValue: 'ask',
    required: false
  },
  {
    key: 'doom_loop',
    label: 'Doom Loop Prevention',
    type: 'enum',
    description: 'Prevent infinite loops',
    enumValues: ['ask', 'allow', 'deny'],
    defaultValue: 'ask',
    required: false
  },
  {
    key: 'external_directory',
    label: 'External Directory Access',
    type: 'enum',
    description: 'Allow access to directories outside project',
    enumValues: ['ask', 'allow', 'deny'],
    defaultValue: 'ask',
    required: false
  }
];

// Command Configuration Schema
export const commandSchema: FieldSchema[] = [
  {
    key: 'template',
    label: 'Template',
    type: 'string',
    description: 'Command template string',
    required: true,
    placeholder: 'Perform task: {args}'
  },
  {
    key: 'description',
    label: 'Description',
    type: 'string',
    description: 'Description of what the command does',
    placeholder: 'This command will...'
  },
  {
    key: 'agent',
    label: 'Agent',
    type: 'string',
    description: 'Agent to use for this command',
    placeholder: 'build'
  },
  {
    key: 'model',
    label: 'Model Override',
    type: 'string',
    description: 'Specific model to use (overrides agent model)',
    placeholder: 'anthropic/claude-3-opus'
  },
  {
    key: 'subtask',
    label: 'Subtask',
    type: 'boolean',
    description: 'Run as a subtask',
    defaultValue: false
  }
];

// Keybinds Configuration Schema
// Note: Keybinds in OpenCode are predefined keys with string values (keybind combinations)
export const keybindsSchema: FieldSchema[] = [
  {
    key: 'value',
    label: 'Key Binding',
    type: 'string',
    description: 'Key combination (e.g., ctrl+x, <leader>q)',
    required: true,
    placeholder: 'ctrl+x'
  }
];

// LSP Configuration Schema
export const lspSchema: FieldSchema[] = [
  {
    key: 'command',
    label: 'LSP Command',
    type: 'stringArray',
    description: 'Command and arguments to start the LSP server',
    required: true,
    placeholder: 'e.g., ["typescript-language-server", "--stdio"]'
  },
  {
    key: 'extensions',
    label: 'File Extensions',
    type: 'stringArray',
    description: 'File extensions this LSP handles (e.g., .ts, .js)',
    placeholder: '.ts'
  },
  {
    key: 'disabled',
    label: 'Disabled',
    type: 'boolean',
    description: 'Disable this LSP server',
    defaultValue: false
  },
  {
    key: 'env',
    label: 'Environment Variables',
    type: 'keyValuePairs',
    description: 'Environment variables for the LSP process'
  },
  {
    key: 'initialization',
    label: 'Initialization Options',
    type: 'object',
    description: 'LSP initialization options (JSON object)'
  }
];

// Tools Configuration Schema
// Note: Tools in OpenCode are simple boolean toggles (tool_name: true/false)
// This schema is simplified to match the actual structure
export const toolsSchema: FieldSchema[] = [
  {
    key: 'enabled',
    label: 'Enabled',
    type: 'boolean',
    description: 'Enable/disable this tool',
    defaultValue: true,
    required: true
  }
];

// MCP Server Configuration Schema
export const mcpSchema: FieldSchema[] = [
  {
    key: 'command',
    label: 'Command',
    type: 'stringArray',
    description: 'Command and arguments to start the MCP server',
    required: true,
    placeholder: 'e.g., ["npx", "-y", "@modelcontextprotocol/server-filesystem"]'
  },
  {
    key: 'environment',
    label: 'Environment Variables',
    type: 'keyValuePairs',
    description: 'Environment variables for the MCP server process'
  },
  {
    key: 'enabled',
    label: 'Enabled',
    type: 'boolean',
    description: 'Enable this MCP server on startup',
    defaultValue: true
  },
  {
    key: 'timeout',
    label: 'Timeout (ms)',
    type: 'number',
    description: 'Connection timeout in milliseconds',
    placeholder: '5000',
    min: 1
  }
];

// Formatter Configuration Schema
export const formatterSchema: FieldSchema[] = [
  {
    key: 'command',
    label: 'Command',
    type: 'stringArray',
    description: 'Command and arguments to run the formatter',
    required: true,
    placeholder: 'e.g., ["prettier", "--write"]'
  },
  {
    key: 'extensions',
    label: 'File Extensions',
    type: 'stringArray',
    description: 'File extensions this formatter handles (e.g., .ts, .js)',
    placeholder: '.js'
  },
  {
    key: 'environment',
    label: 'Environment Variables',
    type: 'keyValuePairs',
    description: 'Environment variables for the formatter process'
  },
  {
    key: 'disabled',
    label: 'Disabled',
    type: 'boolean',
    description: 'Disable this formatter',
    defaultValue: false
  }
];

// File Edited Hook Configuration Schema
// For experimental.hook.file_edited.<glob-pattern>
export const fileEditedHookSchema: FieldSchema[] = [
  {
    key: 'command',
    label: 'Command',
    type: 'stringArray',
    description: 'Command and arguments to execute when files matching the pattern are edited',
    required: true,
    placeholder: 'e.g., ["echo", "File edited"]'
  },
  {
    key: 'environment',
    label: 'Environment Variables',
    type: 'keyValuePairs',
    description: 'Environment variables for the hook command'
  }
];

// Session Completed Hook Configuration Schema
// For experimental.hook.session_completed array items
export const sessionCompletedHookSchema: FieldSchema[] = [
  {
    key: 'command',
    label: 'Command',
    type: 'stringArray',
    description: 'Command and arguments to execute when a session completes',
    required: true,
    placeholder: 'e.g., ["notify-send", "Session completed"]'
  },
  {
    key: 'environment',
    label: 'Environment Variables',
    type: 'keyValuePairs',
    description: 'Environment variables for the hook command'
  }
];
