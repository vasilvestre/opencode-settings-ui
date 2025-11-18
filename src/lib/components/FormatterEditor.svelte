<script lang="ts">
  import { updateOption } from '$lib/config-api';
  
  let { 
    scope = 'global',
    formatters = {}
  }: { 
    scope?: 'global' | 'project' | 'custom';
    formatters?: Record<string, unknown>;
  } = $props();

  // Local state
  let formatterList = $state<Record<string, FormatterConfig>>(normalizeFormatters(formatters));
  let isAdding = $state(false);
  let editingFormatter = $state<string | null>(null);
  let error = $state('');
  let deleteConfirm = $state<string | null>(null);

  // Form state
  let formName = $state('');
  let formCommand = $state<string[]>(['']);
  let formEnvironment = $state<Record<string, string>>({});
  let formExtensions = $state<string[]>([]);
  let formDisabled = $state(false);
  let commandInput = $state('');
  let envKey = $state('');
  let envValue = $state('');
  let extensionInput = $state('');

  interface FormatterConfig {
    disabled?: boolean;
    command: string[];
    environment?: Record<string, string>;
    extensions?: string[];
  }

  // Parse and normalize formatters from config
  function normalizeFormatters(rawFormatters: Record<string, unknown>): Record<string, FormatterConfig> {
    const normalized: Record<string, FormatterConfig> = {};
    
    for (const [key, value] of Object.entries(rawFormatters)) {
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        const formatterObj = value as Record<string, unknown>;
        
        if (Array.isArray(formatterObj.command)) {
          normalized[key] = {
            command: formatterObj.command as string[],
            disabled: typeof formatterObj.disabled === 'boolean' ? formatterObj.disabled : undefined,
            environment: typeof formatterObj.environment === 'object' && !Array.isArray(formatterObj.environment)
              ? formatterObj.environment as Record<string, string>
              : undefined,
            extensions: Array.isArray(formatterObj.extensions) ? formatterObj.extensions as string[] : undefined
          };
        }
      }
    }
    
    return normalized;
  }

  const formatterEntries = $derived(Object.entries(formatterList));

  // Reset form
  function resetForm() {
    formName = '';
    formCommand = [''];
    formEnvironment = {};
    formExtensions = [];
    formDisabled = false;
    commandInput = '';
    envKey = '';
    envValue = '';
    extensionInput = '';
    error = '';
  }

  // Start adding
  function startAdd() {
    resetForm();
    isAdding = true;
    editingFormatter = null;
  }

  // Start editing
  function startEdit(name: string) {
    const formatter = formatterList[name];
    if (!formatter) return;

    formName = name;
    formCommand = [...formatter.command];
    formEnvironment = formatter.environment ? { ...formatter.environment } : {};
    formExtensions = formatter.extensions ? [...formatter.extensions] : [];
    formDisabled = formatter.disabled ?? false;
    commandInput = '';
    envKey = '';
    envValue = '';
    extensionInput = '';
    error = '';
    
    editingFormatter = name;
    isAdding = false;
  }

  // Cancel form
  function cancelForm() {
    resetForm();
    isAdding = false;
    editingFormatter = null;
  }

  // Command array operations
  function addCommandArg() {
    if (!commandInput.trim()) return;
    formCommand = [...formCommand, commandInput.trim()];
    commandInput = '';
  }

  function removeCommandArg(index: number) {
    formCommand = formCommand.filter((_, i) => i !== index);
  }

  function moveCommandUp(index: number) {
    if (index === 0) return;
    const newCmd = [...formCommand];
    [newCmd[index], newCmd[index - 1]] = [newCmd[index - 1], newCmd[index]];
    formCommand = newCmd;
  }

  function moveCommandDown(index: number) {
    if (index === formCommand.length - 1) return;
    const newCmd = [...formCommand];
    [newCmd[index], newCmd[index + 1]] = [newCmd[index + 1], newCmd[index]];
    formCommand = newCmd;
  }

  // Environment operations
  function addEnvVar() {
    if (!envKey.trim()) return;
    formEnvironment = { ...formEnvironment, [envKey.trim()]: envValue.trim() };
    envKey = '';
    envValue = '';
  }

  function removeEnvVar(key: string) {
    const { [key]: _, ...rest } = formEnvironment;
    formEnvironment = rest;
  }

  // Extensions operations
  function addExtension() {
    if (!extensionInput.trim()) return;
    const ext = extensionInput.trim().startsWith('.') ? extensionInput.trim() : `.${extensionInput.trim()}`;
    if (!formExtensions.includes(ext)) {
      formExtensions = [...formExtensions, ext];
    }
    extensionInput = '';
  }

  function removeExtension(ext: string) {
    formExtensions = formExtensions.filter(e => e !== ext);
  }

  // Validate form
  function validateForm(): string | null {
    if (!formName.trim()) {
      return 'Formatter name is required';
    }

    if (!/^[a-z0-9-_]+$/.test(formName)) {
      return 'Formatter name must contain only lowercase letters, numbers, hyphens, and underscores';
    }

    if (isAdding && formatterList[formName]) {
      return 'Formatter name already exists';
    }

    if (formCommand.length === 0 || !formCommand[0].trim()) {
      return 'At least one command argument is required';
    }

    return null;
  }

  // Save formatter
  async function saveFormatter() {
    const validationError = validateForm();
    if (validationError) {
      error = validationError;
      return;
    }

    error = '';

    try {
      const config: FormatterConfig = {
        command: formCommand.filter(c => c.trim()),
        ...(formDisabled && { disabled: formDisabled }),
        ...(Object.keys(formEnvironment).length > 0 && { environment: formEnvironment }),
        ...(formExtensions.length > 0 && { extensions: formExtensions })
      };

      const path = `formatter.${formName}`;
      await updateOption(scope, path, config);

      formatterList = { ...formatterList, [formName]: config };
      cancelForm();
    } catch (err) {
      error = err instanceof Error ? err.message : 'Failed to save formatter';
    }
  }

  // Delete formatter
  function confirmDelete(name: string) {
    deleteConfirm = name;
  }

  async function deleteFormatter(name: string) {
    error = '';

    try {
      const path = `formatter.${name}`;
      await updateOption(scope, path, null);

      const { [name]: _, ...rest } = formatterList;
      formatterList = rest;
      deleteConfirm = null;
    } catch (err) {
      error = err instanceof Error ? err.message : 'Failed to delete formatter';
    }
  }

  // Keyboard shortcuts
  function handleKeydown(event: KeyboardEvent, action: () => void) {
    if (event.key === 'Enter') {
      event.preventDefault();
      action();
    }
  }
</script>

<div class="formatter-editor">
  <div class="header">
    <h3>Code Formatters</h3>
    <button class="add-btn" onclick={startAdd} disabled={isAdding || editingFormatter !== null} type="button">
      + Add Formatter
    </button>
  </div>

  {#if error}
    <div class="error-message">{error}</div>
  {/if}

  {#if isAdding || editingFormatter !== null}
    <div class="formatter-form">
      <h4>{isAdding ? 'Add New Formatter' : `Edit Formatter: ${editingFormatter}`}</h4>

      <div class="form-group">
        <label for="formatterName">Formatter Name *</label>
        <input
          id="formatterName"
          type="text"
          bind:value={formName}
          placeholder="e.g., prettier, black, rustfmt"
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
                <button class="control-btn" onclick={() => moveCommandUp(index)} disabled={index === 0} title="Move up" type="button">↑</button>
                <button class="control-btn" onclick={() => moveCommandDown(index)} disabled={index === formCommand.length - 1} title="Move down" type="button">↓</button>
                <button class="control-btn delete" onclick={() => removeCommandArg(index)} title="Remove" type="button">✕</button>
              </div>
            </div>
          {/each}
        </div>
        <div class="add-item">
          <input type="text" bind:value={commandInput} placeholder="Add command argument..." class="form-input" onkeydown={(e) => handleKeydown(e, addCommandArg)} />
          <button class="secondary-btn" onclick={addCommandArg} disabled={!commandInput.trim()} type="button">Add</button>
        </div>
      </div>

      <div class="form-group">
        <label>File Extensions</label>
        <div class="extensions-list">
          {#each formExtensions as ext (ext)}
            <span class="extension-badge">
              {ext}
              <button class="remove-badge-btn" onclick={() => removeExtension(ext)} type="button">✕</button>
            </span>
          {/each}
        </div>
        <div class="add-item">
          <input type="text" bind:value={extensionInput} placeholder="e.g., .js, .ts, .py" class="form-input" onkeydown={(e) => handleKeydown(e, addExtension)} />
          <button class="secondary-btn" onclick={addExtension} disabled={!extensionInput.trim()} type="button">Add</button>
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
                <button class="control-btn delete" onclick={() => removeEnvVar(key)} title="Remove" type="button">✕</button>
              </div>
            {/each}
          </div>
        {/if}
        <div class="add-item env">
          <input type="text" bind:value={envKey} placeholder="Key" class="form-input" />
          <input type="text" bind:value={envValue} placeholder="Value" class="form-input" onkeydown={(e) => handleKeydown(e, addEnvVar)} />
          <button class="secondary-btn" onclick={addEnvVar} disabled={!envKey.trim()} type="button">Add</button>
        </div>
      </div>

      <div class="form-group">
        <label class="checkbox-label">
          <input type="checkbox" bind:checked={formDisabled} />
          <span>Disabled</span>
        </label>
      </div>

      <div class="form-actions">
        <button class="save-btn" onclick={saveFormatter} type="button">
          {isAdding ? 'Create Formatter' : 'Save Changes'}
        </button>
        <button class="cancel-btn" onclick={cancelForm} type="button">Cancel</button>
      </div>
    </div>
  {/if}

  <div class="formatter-list">
    {#if formatterEntries.length === 0}
      <div class="empty-state">
        <p>No formatters configured</p>
        <p class="hint">Add a formatter to automatically format code files</p>
      </div>
    {:else}
      {#each formatterEntries as [name, formatter] (name)}
        <div class="formatter-card" class:disabled={formatter.disabled}>
          <div class="formatter-header">
            <h4>{name}</h4>
            <div class="formatter-actions">
              <button class="edit-btn" onclick={() => startEdit(name)} disabled={isAdding || editingFormatter !== null} type="button">Edit</button>
              {#if deleteConfirm === name}
                <button class="confirm-delete-btn" onclick={() => deleteFormatter(name)} type="button">Confirm Delete</button>
                <button class="cancel-btn-small" onclick={() => deleteConfirm = null} type="button">Cancel</button>
              {:else}
                <button class="delete-btn" onclick={() => confirmDelete(name)} disabled={isAdding || editingFormatter !== null} type="button">Delete</button>
              {/if}
            </div>
          </div>
          <div class="formatter-details">
            {#if Array.isArray(formatter.command)}
              <div class="detail-row">
                <span class="detail-label">Command:</span>
                <code class="detail-value">{formatter.command.join(' ')}</code>
              </div>
            {/if}
            {#if formatter.extensions && formatter.extensions.length > 0}
              <div class="detail-row">
                <span class="detail-label">Extensions:</span>
                <div class="extensions-display">
                  {#each formatter.extensions as ext (ext)}
                    <span class="extension-badge small">{ext}</span>
                  {/each}
                </div>
              </div>
            {/if}
            {#if formatter.environment && Object.keys(formatter.environment).length > 0}
              <div class="detail-row">
                <span class="detail-label">Environment:</span>
                <code class="detail-value">{Object.keys(formatter.environment).length} variable(s)</code>
              </div>
            {/if}
            <div class="detail-row">
              <span class="detail-label">Status:</span>
              <span class="status-badge" class:enabled={!formatter.disabled}>
                {formatter.disabled ? 'Disabled' : 'Enabled'}
              </span>
            </div>
          </div>
        </div>
      {/each}
    {/if}
  </div>
</div>

<style>
  .formatter-editor {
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
    background: #2196f3;
    color: white;
    border: none;
    border-radius: 6px;
    cursor: pointer;
    font-weight: 500;
    transition: all 0.2s;
  }

  .add-btn:hover:not(:disabled) {
    background: #1976d2;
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

  .formatter-form {
    background: #f9f9f9;
    border: 2px solid #2196f3;
    border-radius: 8px;
    padding: 20px;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .formatter-form h4 {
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
    border-color: #2196f3;
    box-shadow: 0 0 0 3px rgba(33, 150, 243, 0.1);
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

  .add-item {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  .add-item.env input {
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

  .extensions-list {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-bottom: 8px;
  }

  .extension-badge {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 10px;
    background: #e3f2fd;
    color: #1976d2;
    border-radius: 12px;
    font-size: 12px;
    font-weight: 500;
    font-family: 'Monaco', 'Menlo', 'Courier New', monospace;
  }

  .extension-badge.small {
    padding: 3px 8px;
    font-size: 11px;
  }

  .remove-badge-btn {
    background: none;
    border: none;
    color: #1976d2;
    cursor: pointer;
    font-size: 14px;
    padding: 0;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .remove-badge-btn:hover {
    color: #d32f2f;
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
    background: #2196f3;
    color: white;
    border: none;
    border-radius: 6px;
    cursor: pointer;
    font-weight: 500;
    transition: all 0.2s;
  }

  .save-btn:hover {
    background: #1976d2;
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

  .formatter-list {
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

  .formatter-card {
    background: white;
    border: 1px solid #e0e0e0;
    border-radius: 8px;
    padding: 16px;
    transition: all 0.2s;
  }

  .formatter-card.disabled {
    opacity: 0.6;
    background: #f9f9f9;
  }

  .formatter-card:hover {
    border-color: #bdbdbd;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.05);
  }

  .formatter-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 12px;
  }

  .formatter-header h4 {
    margin: 0;
    font-size: 16px;
    font-weight: 600;
    color: #1a1a1a;
  }

  .formatter-actions {
    display: flex;
    gap: 8px;
  }

  .edit-btn,
  .delete-btn {
    padding: 6px 12px;
    border: 1px solid #ddd;
    border-radius: 4px;
    background: white;
    cursor: pointer;
    font-size: 13px;
    transition: all 0.2s;
  }

  .edit-btn:hover:not(:disabled) {
    background: #e3f2fd;
    border-color: #1976d2;
    color: #1976d2;
  }

  .delete-btn:hover:not(:disabled) {
    background: #ffebee;
    border-color: #f44336;
    color: #f44336;
  }

  .edit-btn:disabled,
  .delete-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .confirm-delete-btn {
    padding: 6px 12px;
    background: #f44336;
    color: white;
    border: none;
    border-radius: 4px;
    cursor: pointer;
    font-size: 13px;
    font-weight: 500;
  }

  .confirm-delete-btn:hover {
    background: #d32f2f;
  }

  .cancel-btn-small {
    padding: 6px 12px;
    background: white;
    color: #666;
    border: 1px solid #ddd;
    border-radius: 4px;
    cursor: pointer;
    font-size: 13px;
  }

  .cancel-btn-small:hover {
    background: #f0f0f0;
  }

  .formatter-details {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .detail-row {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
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

  .extensions-display {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .status-badge {
    font-size: 11px;
    font-weight: 600;
    padding: 3px 8px;
    border-radius: 4px;
    background: #ffebee;
    color: #f44336;
  }

  .status-badge.enabled {
    background: #e8f5e9;
    color: #4caf50;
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
      background: #1976d2;
    }

    .add-btn:hover:not(:disabled) {
      background: #1565c0;
    }

    .error-message {
      background: #4a1e1e;
      border-color: #8a1e1e;
    }

    .formatter-form {
      background: #2a2a2a;
      border-color: #1976d2;
    }

    .formatter-form h4 {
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
      border-color: #64b5f6;
      box-shadow: 0 0 0 3px rgba(100, 181, 246, 0.2);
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

    .extension-badge {
      background: #1e3a5f;
      color: #64b5f6;
    }

    .remove-badge-btn {
      color: #64b5f6;
    }

    .remove-badge-btn:hover {
      color: #f44336;
    }

    .checkbox-label span {
      color: #e0e0e0;
    }

    .save-btn {
      background: #1976d2;
    }

    .save-btn:hover {
      background: #1565c0;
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

    .formatter-card {
      background: #2a2a2a;
      border-color: #555;
    }

    .formatter-card.disabled {
      background: #1e1e1e;
    }

    .formatter-card:hover {
      border-color: #666;
    }

    .formatter-header h4 {
      color: #e0e0e0;
    }

    .edit-btn,
    .delete-btn {
      background: #333;
      border-color: #555;
      color: #e0e0e0;
    }

    .edit-btn:hover:not(:disabled) {
      background: #1e3a5f;
      border-color: #64b5f6;
      color: #64b5f6;
    }

    .delete-btn:hover:not(:disabled) {
      background: #4a1e1e;
    }

    .cancel-btn-small {
      background: #333;
      border-color: #555;
      color: #e0e0e0;
    }

    .cancel-btn-small:hover {
      background: #404040;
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

    .status-badge {
      background: #4a1e1e;
      color: #f44336;
    }

    .status-badge.enabled {
      background: #1e4a2e;
      color: #81c784;
    }
  }
</style>
