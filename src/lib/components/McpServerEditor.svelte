<script lang="ts">
  import { updateOption } from '$lib/config-api';
  import { invoke } from '@tauri-apps/api/core';
  
  let { 
    scope = 'global',
    mcpServers = {}
  }: { 
    scope?: 'global' | 'project' | 'custom';
    mcpServers?: Record<string, unknown>;
  } = $props();

  // Parse and normalize MCP servers from the config value
  function normalizeMcpServers(rawServers: Record<string, unknown>): Record<string, McpServerLocal> {
    const normalized: Record<string, McpServerLocal> = {};
    
    for (const [key, value] of Object.entries(rawServers)) {
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        const serverObj = value as Record<string, unknown>;
        
        // Validate required fields
        if (Array.isArray(serverObj.command)) {
          normalized[key] = {
            type: 'local',
            command: serverObj.command as string[],
            environment: typeof serverObj.environment === 'object' && !Array.isArray(serverObj.environment) 
              ? serverObj.environment as Record<string, string> 
              : undefined,
            enabled: typeof serverObj.enabled === 'boolean' ? serverObj.enabled : undefined,
            timeout: typeof serverObj.timeout === 'number' ? serverObj.timeout : undefined
          };
        }
      }
    }
    
    return normalized;
  }

  // Local state
  let servers = $state<Record<string, McpServerLocal>>(normalizeMcpServers(mcpServers));
  let isAdding = $state(false);
  let editingServer = $state<string | null>(null);
  let error = $state('');
  let deleteConfirm = $state<string | null>(null);

  // Form state
  let formServerId = $state('');
  let formCommand = $state<string[]>(['']);
  let formEnvironment = $state<Record<string, string>>({});
  let formEnabled = $state(true);
  let formTimeout = $state<number | undefined>(undefined);
  let commandInput = $state('');
  let envKey = $state('');
  let envValue = $state('');

  interface McpServerLocal {
    type: 'local';
    command: string[];
    environment?: Record<string, string>;
    enabled?: boolean;
    timeout?: number;
  }

  // Get server entries for display
  const serverEntries = $derived(Object.entries(servers));

  // Reset form
  function resetForm() {
    formServerId = '';
    formCommand = [''];
    formEnvironment = {};
    formEnabled = true;
    formTimeout = undefined;
    commandInput = '';
    envKey = '';
    envValue = '';
    error = '';
  }

  // Start adding new server
  function startAdd() {
    resetForm();
    isAdding = true;
    editingServer = null;
  }

  // Start editing existing server
  function startEdit(serverId: string) {
    const server = servers[serverId];
    if (!server) return;

    formServerId = serverId;
    formCommand = [...server.command];
    formEnvironment = server.environment ? { ...server.environment } : {};
    formEnabled = server.enabled ?? true;
    formTimeout = server.timeout;
    commandInput = '';
    envKey = '';
    envValue = '';
    error = '';
    
    editingServer = serverId;
    isAdding = false;
  }

  // Cancel form
  function cancelForm() {
    resetForm();
    isAdding = false;
    editingServer = null;
  }

  // Add command arg
  function addCommandArg() {
    if (!commandInput.trim()) return;
    formCommand = [...formCommand, commandInput.trim()];
    commandInput = '';
  }

  // Remove command arg
  function removeCommandArg(index: number) {
    formCommand = formCommand.filter((_, i) => i !== index);
  }

  // Move command arg up
  function moveCommandUp(index: number) {
    if (index === 0) return;
    const newCmd = [...formCommand];
    [newCmd[index], newCmd[index - 1]] = [newCmd[index - 1], newCmd[index]];
    formCommand = newCmd;
  }

  // Move command arg down
  function moveCommandDown(index: number) {
    if (index === formCommand.length - 1) return;
    const newCmd = [...formCommand];
    [newCmd[index], newCmd[index + 1]] = [newCmd[index + 1], newCmd[index]];
    formCommand = newCmd;
  }

  // Add environment variable
  function addEnvVar() {
    if (!envKey.trim()) return;
    formEnvironment = {
      ...formEnvironment,
      [envKey.trim()]: envValue.trim()
    };
    envKey = '';
    envValue = '';
  }

  // Remove environment variable
  function removeEnvVar(key: string) {
    const { [key]: _, ...rest } = formEnvironment;
    formEnvironment = rest;
  }

  // Validate form
  function validateForm(): string | null {
    if (!formServerId.trim()) {
      return 'Server ID is required';
    }

    if (!/^[a-z0-9-_]+$/.test(formServerId)) {
      return 'Server ID must contain only lowercase letters, numbers, hyphens, and underscores';
    }

    if (isAdding && servers[formServerId]) {
      return 'Server ID already exists';
    }

    if (formCommand.length === 0 || !formCommand[0].trim()) {
      return 'At least one command argument is required';
    }

    if (formTimeout !== undefined && (formTimeout <= 0 || !Number.isInteger(formTimeout))) {
      return 'Timeout must be a positive integer';
    }

    return null;
  }

  // Save server (add or update)
  async function saveServer() {
    const validationError = validateForm();
    if (validationError) {
      error = validationError;
      return;
    }

    error = '';

    try {
      const serverConfig: McpServerLocal = {
        type: 'local',
        command: formCommand.filter(c => c.trim()),
        ...(Object.keys(formEnvironment).length > 0 && { environment: formEnvironment }),
        ...(formEnabled !== true && { enabled: formEnabled }),
        ...(formTimeout !== undefined && { timeout: formTimeout })
      };

      const path = `mcp.${formServerId}`;
      await updateOption(scope, path, serverConfig);

      // Update local state
      servers = {
        ...servers,
        [formServerId]: serverConfig
      };

      cancelForm();
    } catch (err) {
      error = err instanceof Error ? err.message : 'Failed to save server';
    }
  }

  // Toggle enabled state
  async function toggleEnabled(serverId: string) {
    const server = servers[serverId];
    if (!server) return;

    try {
      const currentValue = server.enabled ?? true;
      const newValue = !currentValue;
      
      const updatedServer: McpServerLocal = {
        ...server,
        enabled: newValue
      };
      
      servers = { ...servers, [serverId]: updatedServer };
      
      const path = `mcp.${serverId}`;
      await updateOption(scope, path, updatedServer);
    } catch (err) {
      error = err instanceof Error ? err.message : 'Failed to toggle server status';
    }
  }

  // Check if server is enabled
  function isServerEnabled(server: McpServerLocal): boolean {
    return server.enabled !== false;
  }

  // Delete server with confirmation
  function confirmDelete(serverId: string) {
    deleteConfirm = serverId;
  }

  async function deleteServer(serverId: string) {
    error = '';

    try {
      const path = `mcp.${serverId}`;
      await updateOption(scope, path, null);

      // Update local state
      const { [serverId]: _, ...rest } = servers;
      servers = rest;
      
      deleteConfirm = null;
    } catch (err) {
      error = err instanceof Error ? err.message : 'Failed to delete server';
    }
  }

  // Handle keyboard shortcuts
  function handleKeydown(event: KeyboardEvent, action: () => void) {
    if (event.key === 'Enter') {
      event.preventDefault();
      action();
    }
  }
</script>

<div class="mcp-server-editor">
  <div class="header">
    <h3>MCP Servers</h3>
    <button class="add-btn" onclick={startAdd} disabled={isAdding || editingServer !== null} type="button">
      + Add Server
    </button>
  </div>

  {#if error}
    <div class="error-message">{error}</div>
  {/if}

  {#if isAdding || editingServer !== null}
    <div class="server-form">
      <h4>{isAdding ? 'Add New Server' : `Edit Server: ${editingServer}`}</h4>

      <div class="form-group">
        <label for="serverId">Server ID *</label>
        <input
          id="serverId"
          type="text"
          bind:value={formServerId}
          placeholder="e.g., github, filesystem"
          disabled={!isAdding}
          class="form-input"
        />
        <span class="hint">Lowercase letters, numbers, hyphens, underscores only</span>
      </div>

      <div class="form-group">
        <label>Command Arguments *</label>
        <div class="command-list">
          {#each formCommand as arg, index (index)}
            <div class="command-item">
              <span class="command-arg">{arg}</span>
              <div class="command-controls">
                <button 
                  class="control-btn" 
                  onclick={() => moveCommandUp(index)} 
                  disabled={index === 0}
                  title="Move up"
                  type="button"
                >↑</button>
                <button 
                  class="control-btn" 
                  onclick={() => moveCommandDown(index)} 
                  disabled={index === formCommand.length - 1}
                  title="Move down"
                  type="button"
                >↓</button>
                <button 
                  class="control-btn delete" 
                  onclick={() => removeCommandArg(index)}
                  title="Remove"
                  type="button"
                >✕</button>
              </div>
            </div>
          {/each}
        </div>
        <div class="add-command">
          <input
            type="text"
            bind:value={commandInput}
            placeholder="Add command argument..."
            class="form-input"
            onkeydown={(e) => handleKeydown(e, addCommandArg)}
          />
          <button class="secondary-btn" onclick={addCommandArg} disabled={!commandInput.trim()} type="button">
            Add
          </button>
        </div>
      </div>

      <div class="form-group">
        <label>Environment Variables</label>
        {#if Object.keys(formEnvironment).length > 0}
          <div class="env-list">
            {#each Object.entries(formEnvironment) as [key, value] (key)}
              <div class="env-item">
                <span class="env-key">{key}</span>
                <span class="env-value">{value}</span>
                <button 
                  class="control-btn delete" 
                  onclick={() => removeEnvVar(key)}
                  title="Remove"
                  type="button"
                >✕</button>
              </div>
            {/each}
          </div>
        {/if}
        <div class="add-env">
          <input
            type="text"
            bind:value={envKey}
            placeholder="Key"
            class="form-input"
          />
          <input
            type="text"
            bind:value={envValue}
            placeholder="Value"
            class="form-input"
            onkeydown={(e) => handleKeydown(e, addEnvVar)}
          />
          <button class="secondary-btn" onclick={addEnvVar} disabled={!envKey.trim()} type="button">
            Add
          </button>
        </div>
      </div>

      <div class="form-group">
        <label class="checkbox-label">
          <input type="checkbox" bind:checked={formEnabled} />
          <span>Enabled on startup</span>
        </label>
      </div>

      <div class="form-group">
        <label for="timeout">Timeout (ms)</label>
        <input
          id="timeout"
          type="number"
          bind:value={formTimeout}
          placeholder="5000 (default)"
          min="1"
          class="form-input"
        />
        <span class="hint">Optional: Time to wait for server response</span>
      </div>

      <div class="form-actions">
        <button class="save-btn" onclick={saveServer} type="button">
          {isAdding ? 'Create Server' : 'Save Changes'}
        </button>
        <button class="cancel-btn" onclick={cancelForm} type="button">
          Cancel
        </button>
      </div>
    </div>
  {/if}

  <div class="server-list">
    {#if serverEntries.length === 0}
      <div class="empty-state">
        <p>No MCP servers configured</p>
        <p class="hint">Add a server to connect to external tools and data sources</p>
      </div>
    {:else}
      {#each serverEntries as [serverId, server] (serverId)}
        <div class="server-card" class:server-disabled={!isServerEnabled(server)}>
          <div class="server-header">
            <div class="server-title">
              <h4>{serverId}</h4>
              <span class="status-badge" class:status-enabled={isServerEnabled(server)} class:status-disabled={!isServerEnabled(server)}>
                {isServerEnabled(server) ? '✓ Enabled' : '✗ Disabled'}
              </span>
            </div>
            <div class="server-actions">
              <button 
                class="btn-icon btn-toggle" 
                onclick={() => toggleEnabled(serverId)}
                title={isServerEnabled(server) ? 'Disable' : 'Enable'}
                type="button"
              >
                {isServerEnabled(server) ? '⏸️' : '▶️'}
              </button>
              <button 
                class="btn-icon" 
                onclick={() => startEdit(serverId)}
                disabled={isAdding || editingServer !== null}
                title="Edit"
                type="button"
              >
                ✏️
              </button>
              {#if deleteConfirm === serverId}
                <button 
                  class="btn-icon btn-delete-confirm" 
                  onclick={() => deleteServer(serverId)}
                  title="Confirm Delete"
                  type="button"
                >
                  ✓
                </button>
                <button 
                  class="btn-icon" 
                  onclick={() => deleteConfirm = null}
                  title="Cancel"
                  type="button"
                >
                  ✕
                </button>
              {:else}
                <button 
                  class="btn-icon btn-delete" 
                  onclick={() => confirmDelete(serverId)}
                  disabled={isAdding || editingServer !== null}
                  title="Delete"
                  type="button"
                >
                  🗑️
                </button>
              {/if}
            </div>
          </div>
          <div class="server-details">
            {#if Array.isArray(server.command)}
              <div class="detail-row">
                <span class="detail-label">Command:</span>
                <code class="detail-value">{server.command.join(' ')}</code>
              </div>
            {/if}
            {#if server.environment && typeof server.environment === 'object' && Object.keys(server.environment).length > 0}
              <div class="detail-row">
                <span class="detail-label">Environment:</span>
                <code class="detail-value">{Object.keys(server.environment).length} variable(s)</code>
              </div>
            {/if}
            {#if server.timeout}
              <div class="detail-row">
                <span class="detail-label">Timeout:</span>
                <span class="detail-value">{server.timeout}ms</span>
              </div>
            {/if}
          </div>
        </div>
      {/each}
    {/if}
  </div>
</div>

<style>
  .mcp-server-editor {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding-bottom: 8px;
    border-bottom: 2px solid #e0e0e0;
  }

  .header h3 {
    margin: 0;
    font-size: 18px;
    font-weight: 600;
    color: #1a1a1a;
  }

  .add-btn {
    padding: 8px 16px;
    background: #4caf50;
    color: white;
    border: none;
    border-radius: 6px;
    cursor: pointer;
    font-weight: 500;
    transition: all 0.2s;
  }

  .add-btn:hover:not(:disabled) {
    background: #45a049;
  }

  .add-btn:disabled {
    background: #ccc;
    cursor: not-allowed;
  }

  .error-message {
    font-size: 13px;
    color: #d32f2f;
    padding: 10px 12px;
    background: #ffebee;
    border-radius: 6px;
    border: 1px solid #f44336;
  }

  .server-form {
    background: #f9f9f9;
    border: 2px solid #4caf50;
    border-radius: 8px;
    padding: 20px;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .server-form h4 {
    margin: 0;
    font-size: 16px;
    color: #1a1a1a;
  }

  .form-group {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .form-group label {
    font-size: 13px;
    font-weight: 500;
    color: #333;
  }

  .form-input {
    padding: 8px 12px;
    font-size: 14px;
    border: 1px solid #ccc;
    border-radius: 6px;
    background: white;
    font-family: 'Monaco', 'Menlo', 'Courier New', monospace;
  }

  .form-input:focus {
    outline: none;
    border-color: #4caf50;
    box-shadow: 0 0 0 3px rgba(76, 175, 80, 0.1);
  }

  .form-input:disabled {
    background: #f0f0f0;
    cursor: not-allowed;
  }

  .hint {
    font-size: 11px;
    color: #999;
  }

  .command-list,
  .env-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-bottom: 8px;
  }

  .command-item,
  .env-item {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 12px;
    background: white;
    border: 1px solid #e0e0e0;
    border-radius: 6px;
  }

  .command-arg {
    flex: 1;
    font-family: 'Monaco', 'Menlo', 'Courier New', monospace;
    font-size: 13px;
    color: #333;
  }

  .command-controls {
    display: flex;
    gap: 4px;
  }

  .control-btn {
    padding: 4px 8px;
    border: 1px solid #ddd;
    border-radius: 4px;
    background: white;
    cursor: pointer;
    font-size: 11px;
    transition: all 0.2s;
  }

  .control-btn:hover:not(:disabled) {
    background: #f0f0f0;
    border-color: #ccc;
  }

  .control-btn:disabled {
    opacity: 0.3;
    cursor: not-allowed;
  }

  .control-btn.delete:hover:not(:disabled) {
    background: #ffebee;
    border-color: #f44336;
    color: #f44336;
  }

  .add-command,
  .add-env {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  .add-env input {
    flex: 1;
  }

  .env-key {
    font-family: 'Monaco', 'Menlo', 'Courier New', monospace;
    font-size: 13px;
    font-weight: 600;
    color: #333;
    min-width: 100px;
  }

  .env-value {
    flex: 1;
    font-family: 'Monaco', 'Menlo', 'Courier New', monospace;
    font-size: 13px;
    color: #666;
  }

  .checkbox-label {
    display: flex;
    align-items: center;
    gap: 8px;
    cursor: pointer;
  }

  .checkbox-label input[type="checkbox"] {
    cursor: pointer;
    width: 18px;
    height: 18px;
  }

  .checkbox-label span {
    font-size: 14px;
    color: #333;
  }

  .form-actions {
    display: flex;
    gap: 12px;
    margin-top: 8px;
  }

  .save-btn {
    flex: 1;
    padding: 10px 20px;
    background: #4caf50;
    color: white;
    border: none;
    border-radius: 6px;
    cursor: pointer;
    font-weight: 500;
    transition: all 0.2s;
  }

  .save-btn:hover {
    background: #45a049;
  }

  .cancel-btn,
  .secondary-btn {
    padding: 10px 20px;
    background: white;
    color: #666;
    border: 1px solid #ddd;
    border-radius: 6px;
    cursor: pointer;
    font-weight: 500;
    transition: all 0.2s;
  }

  .cancel-btn:hover,
  .secondary-btn:hover:not(:disabled) {
    background: #f0f0f0;
    border-color: #ccc;
  }

  .secondary-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .server-list {
    display: grid;
    gap: 12px;
  }

  .empty-state {
    text-align: center;
    padding: 40px 20px;
    background: white;
    border: 2px dashed #e0e0e0;
    border-radius: 8px;
    color: #666;
  }

  .empty-state p {
    margin: 8px 0;
  }

  .server-card {
    background: white;
    border: 1px solid #e0e0e0;
    border-radius: 8px;
    padding: 16px;
    transition: all 0.2s;
  }

  .server-card:hover {
    border-color: #bdbdbd;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.05);
  }

  .server-card.server-disabled {
    opacity: 0.6;
    background: #f8f9fa;
  }

  .server-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 12px;
  }

  .server-title {
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }

  .server-header h4 {
    margin: 0;
    font-size: 16px;
    font-weight: 600;
    color: #1a1a1a;
  }

  .server-actions {
    display: flex;
    gap: 0.5rem;
  }

  /* Unified button styles matching GenericCrudEditor */
  .btn-icon {
    padding: 0.35rem 0.5rem;
    background: transparent;
    border: 1px solid #dee2e6;
    border-radius: 4px;
    cursor: pointer;
    font-size: 1rem;
    transition: all 0.15s;
  }

  .btn-icon:hover:not(:disabled) {
    background: #e9ecef;
  }

  .btn-icon:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .btn-toggle {
    background: #e3f2fd;
    border: 1px solid #90caf9;
  }

  .btn-toggle:hover {
    background: #bbdefb;
  }

  .btn-delete:hover:not(:disabled) {
    background: #fff5f5;
    border-color: #fcc;
  }

  .btn-delete-confirm {
    background: #d4edda;
    border-color: #c3e6cb;
    color: #155724;
  }

  .btn-delete-confirm:hover {
    background: #c3e6cb;
  }

  .server-details {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .detail-row {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .detail-label {
    font-size: 12px;
    font-weight: 500;
    color: #666;
    min-width: 90px;
  }

  .detail-value {
    font-size: 12px;
    color: #333;
  }

  code.detail-value {
    font-family: 'Monaco', 'Menlo', 'Courier New', monospace;
    background: #f5f5f5;
    padding: 2px 6px;
    border-radius: 3px;
  }

  /* Unified status badge styles matching GenericCrudEditor */
  .status-badge {
    padding: 0.25rem 0.5rem;
    border-radius: 12px;
    font-size: 0.75rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.5px;
  }

  .status-enabled {
    background: #d4edda;
    color: #155724;
    border: 1px solid #c3e6cb;
  }

  .status-disabled {
    background: #f8d7da;
    color: #721c24;
    border: 1px solid #f5c6cb;
  }

  /* Dark mode */
  @media (prefers-color-scheme: dark) {
    .header {
      border-bottom-color: #404040;
    }

    .header h3 {
      color: #e0e0e0;
    }

    .add-btn {
      background: #388e3c;
    }

    .add-btn:hover:not(:disabled) {
      background: #2e7d32;
    }

    .error-message {
      background: #4a1e1e;
      border-color: #8a1e1e;
    }

    .server-form {
      background: #2a2a2a;
      border-color: #388e3c;
    }

    .server-form h4 {
      color: #e0e0e0;
    }

    .form-group label {
      color: #e0e0e0;
    }

    .form-input {
      background: #1a1a1a;
      border-color: #555;
      color: #e0e0e0;
    }

    .form-input:focus {
      border-color: #81c784;
      box-shadow: 0 0 0 3px rgba(129, 199, 132, 0.2);
    }

    .form-input:disabled {
      background: #333;
    }

    .command-item,
    .env-item {
      background: #1e1e1e;
      border-color: #555;
    }

    .command-arg,
    .env-key {
      color: #e0e0e0;
    }

    .env-value {
      color: #999;
    }

    .control-btn {
      background: #333;
      border-color: #555;
      color: #e0e0e0;
    }

    .control-btn:hover:not(:disabled) {
      background: #404040;
    }

    .control-btn.delete:hover:not(:disabled) {
      background: #4a1e1e;
    }

    .checkbox-label span {
      color: #e0e0e0;
    }

    .save-btn {
      background: #388e3c;
    }

    .save-btn:hover {
      background: #2e7d32;
    }

    .cancel-btn,
    .secondary-btn {
      background: #333;
      border-color: #555;
      color: #e0e0e0;
    }

    .cancel-btn:hover,
    .secondary-btn:hover:not(:disabled) {
      background: #404040;
    }

    .empty-state {
      background: #2a2a2a;
      border-color: #555;
      color: #999;
    }

    .server-card {
      background: #2a2a2a;
      border-color: #555;
    }

    .server-card:hover {
      border-color: #666;
    }

    .server-card.server-disabled {
      background: #1a1a1a;
    }

    .server-header h4 {
      color: #e0e0e0;
    }

    .btn-icon {
      background: #333;
      border-color: #555;
      color: #e0e0e0;
    }

    .btn-icon:hover:not(:disabled) {
      background: #404040;
    }

    .btn-toggle {
      background: #1e3a5f;
      border-color: #64b5f6;
    }

    .btn-toggle:hover {
      background: #2a4a6f;
    }

    .btn-delete:hover:not(:disabled) {
      background: #4a1e1e;
      border-color: #f44336;
    }

    .btn-delete-confirm {
      background: #1e4a2e;
      border-color: #81c784;
      color: #81c784;
    }

    .btn-delete-confirm:hover {
      background: #2e5a3e;
    }

    .detail-label {
      color: #999;
    }

    .detail-value {
      color: #e0e0e0;
    }

    code.detail-value {
      background: #1a1a1a;
    }

    .status-enabled {
      background: #1e4a2e;
      color: #81c784;
      border-color: #2e5a3e;
    }

    .status-disabled {
      background: #4a1e1e;
      color: #f44336;
      border-color: #6a2e2e;
    }
  }
</style>
