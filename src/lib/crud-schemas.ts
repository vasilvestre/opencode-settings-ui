/**
 * V2 field schemas for GenericCrudEditor.
 *
 * Keys, types, enums and defaults are derived from src/lib/schemas/config.json
 * ($defs Config.AgentEncoded, Config.CommandEncoded, ...). Field help text comes
 * from the reference lookup, so descriptions stay empty here.
 */

export interface FieldSchema {
  key: string;
  label: string;
  type: 'string' | 'number' | 'boolean' | 'array' | 'object' | 'enum' | 'stringArray' | 'keyValuePairs' | 'nestedObject';
  description?: string;
  required?: boolean;
  defaultValue?: unknown;
  placeholder?: string;
  enumValues?: string[];
  min?: number;
  max?: number;
  pattern?: string;
  nestedSchema?: FieldSchema[];
}

// $defs Config.AgentEncoded
export const agentSchema: FieldSchema[] = [
  { key: 'model', label: 'Model', type: 'string' },
  { key: 'request', label: 'Request', type: 'object' },
  { key: 'system', label: 'System', type: 'string' },
  { key: 'description', label: 'Description', type: 'string' },
  { key: 'mode', label: 'Mode', type: 'enum', enumValues: ['subagent', 'primary', 'all'] },
  { key: 'hidden', label: 'Hidden', type: 'boolean' },
  { key: 'color', label: 'Color', type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
  { key: 'steps', label: 'Steps', type: 'number' },
  { key: 'disabled', label: 'Disabled', type: 'boolean' },
  { key: 'permissions', label: 'Permissions', type: 'array' },
];

// $defs Config.CommandEncoded
export const commandSchema: FieldSchema[] = [
  { key: 'template', label: 'Template', type: 'string', required: true },
  { key: 'description', label: 'Description', type: 'string' },
  { key: 'agent', label: 'Agent', type: 'string' },
  { key: 'model', label: 'Model', type: 'string' },
  { key: 'subagent', label: 'Subagent', type: 'boolean' },
  { key: 'subtask', label: 'Subtask', type: 'boolean' },
];

// $defs Config.ModelEncoded (subset rendered by the provider editor)
export const modelSchema: FieldSchema[] = [
  { key: 'modelID', label: 'Model ID', type: 'string' },
  { key: 'type', label: 'Type', type: 'string' },
  { key: 'family', label: 'Family', type: 'string' },
  { key: 'name', label: 'Name', type: 'string' },
  { key: 'releaseDate', label: 'Release Date', type: 'string' },
  { key: 'package', label: 'Package', type: 'string' },
  { key: 'disabled', label: 'Disabled', type: 'boolean' },
  { key: 'compatibility', label: 'Compatibility', type: 'object' },
  { key: 'settings', label: 'Settings', type: 'object' },
  { key: 'headers', label: 'Headers', type: 'keyValuePairs' },
  { key: 'body', label: 'Body', type: 'object' },
  { key: 'capabilities', label: 'Capabilities', type: 'object' },
  { key: 'variants', label: 'Variants', type: 'array' },
  { key: 'cost', label: 'Cost', type: 'object' },
  { key: 'limit', label: 'Limit', type: 'object' },
];

// $defs Config.ProviderEncoded
export const providerSchema: FieldSchema[] = [
  { key: 'canonical', label: 'Canonical', type: 'string' },
  { key: 'name', label: 'Name', type: 'string' },
  { key: 'env', label: 'Env', type: 'stringArray' },
  { key: 'package', label: 'Package', type: 'string' },
  { key: 'compatibility', label: 'Compatibility', type: 'object' },
  { key: 'settings', label: 'Settings', type: 'object' },
  { key: 'headers', label: 'Headers', type: 'keyValuePairs' },
  { key: 'body', label: 'Body', type: 'object' },
  { key: 'identity', label: 'Identity', type: 'string' },
  { key: 'models', label: 'Models', type: 'object' },
];

// $defs Mcp.LocalConfigEncoded / Mcp.RemoteConfigEncoded
export const mcpSchema: FieldSchema[] = [
  { key: 'type', label: 'Type', type: 'enum', enumValues: ['local', 'remote'], defaultValue: 'local', required: true },
  { key: 'command', label: 'Command', type: 'stringArray', required: true },
  { key: 'cwd', label: 'Cwd', type: 'string' },
  { key: 'environment', label: 'Environment', type: 'keyValuePairs' },
  { key: 'url', label: 'Url', type: 'string', required: true },
  { key: 'headers', label: 'Headers', type: 'keyValuePairs' },
  { key: 'oauth', label: 'OAuth', type: 'object' },
  { key: 'identity', label: 'Identity', type: 'string' },
  { key: 'disabled', label: 'Disabled', type: 'boolean' },
  { key: 'codemode', label: 'Codemode', type: 'boolean' },
  { key: 'protocol', label: 'Protocol', type: 'enum', enumValues: ['legacy', 'auto', '2026-07-28'] },
  { key: 'pool', label: 'Pool', type: 'boolean' },
  { key: 'timeout', label: 'Timeout', type: 'object' },
];

// $defs Config.LSP.ServerEncoded
export const lspSchema: FieldSchema[] = [
  { key: 'command', label: 'Command', type: 'stringArray', required: true },
  { key: 'extensions', label: 'Extensions', type: 'stringArray' },
  { key: 'disabled', label: 'Disabled', type: 'boolean', defaultValue: false },
  { key: 'env', label: 'Env', type: 'keyValuePairs' },
  { key: 'initialization', label: 'Initialization', type: 'object' },
];

// $defs Config.Formatter.EntryEncoded
export const formatterSchema: FieldSchema[] = [
  { key: 'disabled', label: 'Disabled', type: 'boolean', defaultValue: false },
  { key: 'command', label: 'Command', type: 'stringArray' },
  { key: 'environment', label: 'Environment', type: 'keyValuePairs' },
  { key: 'extensions', label: 'Extensions', type: 'stringArray' },
];

// $defs Config.Plugin.EntryEncoded
export const pluginSchema: FieldSchema[] = [
  { key: 'package', label: 'Package', type: 'string', required: true },
  { key: 'options', label: 'Options', type: 'object' },
];

export const permissionRuleSchema: FieldSchema[] = [
  { key: 'action', label: 'Action', type: 'string', required: true },
  { key: 'resource', label: 'Resource', type: 'string', required: true },
  { key: 'effect', label: 'Effect', type: 'enum', enumValues: ['allow', 'deny', 'ask'], required: true },
];

// $defs ConfigV2.Experimental.Policy
export const policyRuleSchema: FieldSchema[] = [
  {
    key: 'action',
    label: 'Action',
    type: 'enum',
    enumValues: [
      'provider.use',
      'tool.use',
      'experimental.tool.auto',
      'experimental.permission.save',
      'experimental.server.pair',
      'integration.connect',
      'integration.use',
      'mcp.use',
      'skill.use',
      'plugin.use',
      'websearch.use',
    ],
    required: true,
  },
  { key: 'resource', label: 'Resource', type: 'string', required: true },
  { key: 'effect', label: 'Effect', type: 'enum', enumValues: ['allow', 'deny'], required: true },
];

// $defs Config.Reference.GitEncoded
export const gitReferenceSchema: FieldSchema[] = [
  { key: 'repository', label: 'Repository', type: 'string', required: true },
  { key: 'branch', label: 'Branch', type: 'string' },
  { key: 'description', label: 'Description', type: 'string' },
  { key: 'hidden', label: 'Hidden', type: 'boolean' },
];

// $defs Config.Reference.LocalEncoded
export const localReferenceSchema: FieldSchema[] = [
  { key: 'path', label: 'Path', type: 'string', required: true },
  { key: 'description', label: 'Description', type: 'string' },
  { key: 'hidden', label: 'Hidden', type: 'boolean' },
];

// $defs Config.Worktree
export const worktreeSchema: FieldSchema[] = [
  { key: 'directory', label: 'Directory', type: 'string', required: true },
];
