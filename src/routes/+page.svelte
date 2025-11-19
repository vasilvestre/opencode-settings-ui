<script lang="ts">
  import { onMount } from 'svelte';
  import ToggleSwitch from '$lib/components/ToggleSwitch.svelte';
  import StringOption from '$lib/components/StringOption.svelte';
  import NumberOption from '$lib/components/NumberOption.svelte';
  import ArrayOption from '$lib/components/ArrayOption.svelte';
  import ObjectOption from '$lib/components/ObjectOption.svelte';
  import GenericCrudEditor from '$lib/components/GenericCrudEditor.svelte';
  import { agentSchema, providerSchema, commandSchema, lspSchema, permissionSchema, keybindsSchema, mcpSchema, formatterSchema, fileEditedHookSchema, sessionCompletedHookSchema } from '$lib/crud-schemas';
  import { getAllOptions, getOptionsFromScope, getConfigPath, updateOption } from '$lib/config-api';
  import type { ConfigOption } from '$lib/types';
  import type { ConfigScope } from '$lib/config-api';

  type Tab = 'mcp' | 'formatters' | 'agent' | 'provider' | 'command' | 'lsp' | 'watcher' | 'mode' | 'permission' | 'keybinds' | 'experimental' | 'general';

  let allOptions = $state<ConfigOption[]>([]);
  let error = $state<string | null>(null);
  let loading = $state(false);
  let targetScope = $state<ConfigScope>('global');
  let activeTab = $state<Tab>('general');
  let globalPath = $state<string>('~/.config/opencode/opencode.json');
  let projectPath = $state<string>('./opencode.json');

  async function loadOptions() {
    loading = true;
    error = null;
    try {
      // Load options from the selected scope only
      allOptions = await getOptionsFromScope(targetScope);
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    } finally {
      loading = false;
    }
  }

  // Reload options when scope changes
  $effect(() => {
    // React to scope changes
    void targetScope;
    loadOptions();
  });

  async function loadConfigPaths() {
    try {
      globalPath = await getConfigPath('global');
      projectPath = await getConfigPath('project');
    } catch (err) {
      // Keep default paths if loading fails
      console.error('Failed to load config paths:', err);
    }
  }

  onMount(() => {
    loadOptions();
    loadConfigPaths();
  });

  // Extract specific config objects for CRUD editors
  const mcpOption = $derived(allOptions.find(opt => opt.path === 'mcp'));
  const formatterOption = $derived(allOptions.find(opt => opt.path === 'formatter'));
  const agentOption = $derived(allOptions.find(opt => opt.path === 'agent'));
  const providerOption = $derived(allOptions.find(opt => opt.path === 'provider'));
  const commandOption = $derived(allOptions.find(opt => opt.path === 'command'));
  const lspOption = $derived(allOptions.find(opt => opt.path === 'lsp'));
  const watcherOption = $derived(allOptions.find(opt => opt.path === 'watcher'));
  const modeOption = $derived(allOptions.find(opt => opt.path === 'mode'));
  const permissionOption = $derived(allOptions.find(opt => opt.path === 'permission'));
  const keybindsOption = $derived(allOptions.find(opt => opt.path === 'keybinds'));
  const experimentalOption = $derived(allOptions.find(opt => opt.path === 'experimental'));
  
  // Extract nested experimental options
  const fileEditedHooksOption = $derived(allOptions.find(opt => opt.path === 'experimental.hook.file_edited'));
  const sessionCompletedHooksOption = $derived(allOptions.find(opt => opt.path === 'experimental.hook.session_completed'));
  
  // Extract nested watcher options
  const watcherIgnoreOption = $derived(allOptions.find(opt => opt.path === 'watcher.ignore'));
  
  // General options: exclude top-level objects with CRUD editors and their nested paths
  // Also filter out nested properties (they'll be shown inside their parent ObjectOption)
  const excludedPaths = ['mcp', 'formatter', 'agent', 'provider', 'command', 'lsp', 'watcher', 'mode', 'permission', 'keybinds', 'experimental'];
  const generalOptions = $derived(
    allOptions.filter(opt => {
      const topLevel = opt.path.split('.')[0];
      // Exclude paths that are handled by dedicated tabs
      if (excludedPaths.includes(topLevel)) {
        return false;
      }
      // Only show top-level properties (no nested paths like "tui.scroll_speed")
      // Nested properties will be shown by ObjectOption component
      return !opt.path.includes('.');
    })
  );

  function switchTab(tab: Tab) {
    activeTab = tab;
  }
</script>

<main class="container">
  <header>
    <h1>OpenCode Settings</h1>
    <p class="subtitle">Configuration Manager</p>
  </header>

  {#if error}
    <div class="error">
      <strong>Error:</strong> {error}
      <button class="error-close" onclick={() => error = null}>×</button>
    </div>
  {/if}

  <div class="controls">
    <div class="scope-selector">
      <label for="scope">Save changes to:</label>
      <select id="scope" bind:value={targetScope} disabled={loading}>
        <option value="global">Global ({globalPath})</option>
        <option value="project">Project ({projectPath})</option>
      </select>
    </div>
    
    <button class="reload-btn" onclick={loadOptions} disabled={loading}>
      {loading ? 'Loading...' : 'Reload Options'}
    </button>
  </div>

  <nav class="tabs">
    <button 
      class="tab" 
      class:active={activeTab === 'mcp'}
      onclick={() => switchTab('mcp')}
      type="button"
    >
      <span class="tab-icon">🔌</span>
      <span class="tab-label">MCP</span>
    </button>
    <button 
      class="tab" 
      class:active={activeTab === 'formatters'}
      onclick={() => switchTab('formatters')}
      type="button"
    >
      <span class="tab-icon">✨</span>
      <span class="tab-label">Formatters</span>
    </button>
    <button 
      class="tab" 
      class:active={activeTab === 'agent'}
      onclick={() => switchTab('agent')}
      type="button"
    >
      <span class="tab-icon">🤖</span>
      <span class="tab-label">Agents</span>
    </button>
    <button 
      class="tab" 
      class:active={activeTab === 'provider'}
      onclick={() => switchTab('provider')}
      type="button"
    >
      <span class="tab-icon">🌐</span>
      <span class="tab-label">Providers</span>
    </button>
    <button 
      class="tab" 
      class:active={activeTab === 'command'}
      onclick={() => switchTab('command')}
      type="button"
    >
      <span class="tab-icon">💻</span>
      <span class="tab-label">Commands</span>
    </button>
    <button 
      class="tab" 
      class:active={activeTab === 'lsp'}
      onclick={() => switchTab('lsp')}
      type="button"
    >
      <span class="tab-icon">🔧</span>
      <span class="tab-label">LSP</span>
    </button>
    <button 
      class="tab" 
      class:active={activeTab === 'watcher'}
      onclick={() => switchTab('watcher')}
      type="button"
    >
      <span class="tab-icon">👁️</span>
      <span class="tab-label">Watcher</span>
    </button>
    <button 
      class="tab" 
      class:active={activeTab === 'mode'}
      onclick={() => switchTab('mode')}
      type="button"
    >
      <span class="tab-icon">🔀</span>
      <span class="tab-label">Mode</span>
    </button>
    <button 
      class="tab" 
      class:active={activeTab === 'permission'}
      onclick={() => switchTab('permission')}
      type="button"
    >
      <span class="tab-icon">🔒</span>
      <span class="tab-label">Permissions</span>
    </button>
    <button 
      class="tab" 
      class:active={activeTab === 'keybinds'}
      onclick={() => switchTab('keybinds')}
      type="button"
    >
      <span class="tab-icon">⌨️</span>
      <span class="tab-label">Keybinds</span>
    </button>
    <button 
      class="tab" 
      class:active={activeTab === 'experimental'}
      onclick={() => switchTab('experimental')}
      type="button"
    >
      <span class="tab-icon">🧪</span>
      <span class="tab-label">Experimental</span>
    </button>
    <button 
      class="tab" 
      class:active={activeTab === 'general'}
      onclick={() => switchTab('general')}
      type="button"
    >
      <span class="tab-icon">⚙️</span>
      <span class="tab-label">General</span>
    </button>
  </nav>

  <div class="content">
    {#if loading}
      <div class="loading">Loading configuration options...</div>
    {:else if activeTab === 'mcp'}
      <GenericCrudEditor
        configKey="mcp"
        scope={targetScope}
        items={mcpOption?.value as Record<string, unknown> ?? {}}
        itemLabel="MCP Server"
        itemLabelPlural="MCP Servers"
        schema={mcpSchema}
        icon="🔌"
        emptyMessage="No MCP servers configured yet."
        addButtonText="Add Server"
        enabledField="enabled"
      />
    {:else if activeTab === 'formatters'}
      <GenericCrudEditor
        configKey="formatter"
        scope={targetScope}
        items={formatterOption?.value as Record<string, unknown> ?? {}}
        itemLabel="Formatter"
        itemLabelPlural="Formatters"
        schema={formatterSchema}
        icon="✨"
        emptyMessage="No formatters configured yet."
        addButtonText="Add Formatter"
        enabledField="disabled"
      />
    {:else if activeTab === 'agent'}
      <GenericCrudEditor
        configKey="agent"
        scope={targetScope}
        items={agentOption?.value as Record<string, unknown> ?? {}}
        itemLabel="Agent"
        itemLabelPlural="Agents"
        idField="name"
        schema={agentSchema}
        icon="🤖"
        emptyMessage="No agents configured yet."
        addButtonText="Add Agent"
        enabledField="disable"
      />
    {:else if activeTab === 'provider'}
      <GenericCrudEditor
        configKey="provider"
        scope={targetScope}
        items={providerOption?.value as Record<string, unknown> ?? {}}
        itemLabel="Provider"
        itemLabelPlural="Providers"
        idField="name"
        schema={providerSchema}
        icon="🌐"
        emptyMessage="No custom providers configured."
        addButtonText="Add Provider"
      />
    {:else if activeTab === 'command'}
      <GenericCrudEditor
        configKey="command"
        scope={targetScope}
        items={commandOption?.value as Record<string, unknown> ?? {}}
        itemLabel="Command"
        itemLabelPlural="Commands"
        idField="name"
        schema={commandSchema}
        icon="💻"
        emptyMessage="No custom commands configured."
        addButtonText="Add Command"
      />
    {:else if activeTab === 'lsp'}
      <GenericCrudEditor
        configKey="lsp"
        scope={targetScope}
        items={lspOption?.value as Record<string, unknown> ?? {}}
        itemLabel="LSP Server"
        itemLabelPlural="LSP Servers"
        idField="name"
        schema={lspSchema}
        icon="🔧"
        emptyMessage="No LSP servers configured."
        addButtonText="Add LSP Server"
        enabledField="disabled"
      />
    {:else if activeTab === 'watcher'}
      <div class="simple-editor">
        <h2>👁️ File Watcher Configuration</h2>
        <p class="hint">Configure file watcher settings.</p>
        
        <div class="warning-box">
          <span class="warning-icon">⚠️</span>
          <div class="warning-content">
            <strong>Note:</strong> The <code>watcher</code> configuration is not officially documented.
            <p style="margin-top: 0.5rem;">This setting appears in the OpenCode schema but its exact behavior is not documented. Use with caution and test thoroughly.</p>
          </div>
        </div>

        <div class="options-grid">
          {#if watcherIgnoreOption}
            <ArrayOption option={watcherIgnoreOption} scope={targetScope} />
          {:else}
            <p class="empty-hint">No watcher configuration set.</p>
          {/if}
        </div>
      </div>
    {:else if activeTab === 'mode'}
      <div class="simple-editor">
        <div class="deprecation-warning">
          <h2>🔀 Mode Configuration</h2>
          <div class="warning-box">
            <span class="warning-icon">⚠️</span>
            <div class="warning-content">
              <strong>Deprecated:</strong> The <code>mode</code> field is deprecated. Please use the <strong>Agent</strong> tab instead.
              <button 
                class="link-button" 
                onclick={() => switchTab('agent')}
                type="button"
              >
                Go to Agent Configuration →
              </button>
            </div>
          </div>
        </div>
        
        <p class="hint">For backwards compatibility, you can still edit mode configuration here. Consider migrating to the Agent tab.</p>
        
        <div class="options-grid">
          {#each allOptions.filter(opt => {
            // Only show direct children of 'mode' (like 'mode.build', 'mode.plan')
            // Filter out deeper nested properties (they'll be shown by ObjectOption)
            const parts = opt.path.split('.');
            return parts[0] === 'mode' && parts.length === 2;
          }) as option (option.path)}
            <div class="option-wrapper" class:option-unset={!option.isSet}>
              {#if !option.isSet}
                <span class="unset-badge" title="Not configured in {targetScope} scope">Available</span>
              {/if}
              {#if option.valueType === 'object'}
                <ObjectOption {option} scope={targetScope} />
              {:else if option.valueType === 'string'}
                <StringOption {option} scope={targetScope} />
              {:else if option.valueType === 'number'}
                <NumberOption {option} scope={targetScope} />
              {:else if option.valueType === 'boolean'}
                <ToggleSwitch
                  label={option.label}
                  path={option.path}
                  checked={option.value as boolean}
                  disabled={loading}
                  onToggle={async () => {
                    try {
                      const newValue = !(option.value as boolean);
                      await updateOption(targetScope, option.path, newValue);
                      await loadOptions();
                    } catch (err) {
                      error = err instanceof Error ? err.message : 'Failed to toggle option';
                    }
                  }}
                />
              {/if}
            </div>
          {/each}
        </div>
      </div>
    {:else if activeTab === 'permission'}
      <div class="simple-editor">
        <h2>🔒 Global Permissions</h2>
        <p class="hint">Configure default permissions for all tools. These can be overridden per-agent.</p>
        <div class="options-grid">
          {#each allOptions.filter(opt => opt.path.startsWith('permission.')) as option (option.path)}
            {#if option.valueType === 'string'}
              <StringOption {option} scope={targetScope} />
            {:else if option.valueType === 'object'}
              <ObjectOption {option} scope={targetScope} />
            {/if}
          {/each}
        </div>
      </div>
    {:else if activeTab === 'keybinds'}
      <div class="simple-editor">
        <h2>⌨️ Keybind Configuration</h2>
        <p class="hint">Customize keyboard shortcuts for OpenCode. Use <code>&lt;leader&gt;</code> for the leader key.</p>
        <div class="options-grid">
          {#each allOptions.filter(opt => opt.path.startsWith('keybinds.')) as option (option.path)}
            {#if option.valueType === 'string'}
              <StringOption {option} scope={targetScope} />
            {/if}
          {/each}
        </div>
      </div>
    {:else if activeTab === 'experimental'}
      <div class="experimental-tab">
        <div class="tab-header">
          <h2>🧪 Experimental Features</h2>
          <p class="hint">Configure experimental features and hooks. These features may change in future versions.</p>
        </div>

        <!-- File Edited Hooks -->
        <section class="experimental-section">
          <h3>📝 File Edited Hooks</h3>
          <p class="section-hint">Execute commands when specific files are edited (using glob patterns).</p>
          <GenericCrudEditor
            configKey="experimental.hook.file_edited"
            scope={targetScope}
            items={fileEditedHooksOption?.value as Record<string, unknown> ?? {}}
            itemLabel="File Pattern Hook"
            itemLabelPlural="File Pattern Hooks"
            schema={fileEditedHookSchema}
            icon="📝"
            emptyMessage="No file edited hooks configured yet."
            addButtonText="Add Hook"
          />
        </section>

        <!-- Session Completed Hooks -->
        <section class="experimental-section">
          <h3>✅ Session Completed Hooks</h3>
          <p class="section-hint">Execute commands when an OpenCode session completes.</p>
          <div class="options-grid">
            {#if sessionCompletedHooksOption}
              <ArrayOption option={sessionCompletedHooksOption} scope={targetScope} />
            {:else}
              <p class="empty-hint">No session completed hooks configured.</p>
            {/if}
          </div>
        </section>

        <!-- Other Experimental Options -->
        <section class="experimental-section">
          <h3>⚙️ Other Settings</h3>
          <div class="options-grid">
            {#each allOptions.filter(opt => 
              opt.path.startsWith('experimental.') && 
              !opt.path.startsWith('experimental.hook.')
            ) as option (option.path)}
              <div class="option-wrapper" class:option-unset={!option.isSet}>
                {#if !option.isSet}
                  <span class="unset-badge" title="Not configured in {targetScope} scope">Available</span>
                {/if}
                {#if option.valueType === 'boolean'}
                  <ToggleSwitch
                    label={option.label}
                    path={option.path}
                    checked={option.value as boolean}
                    disabled={loading}
                    onToggle={async () => {
                      try {
                        loading = true;
                        const newValue = !(option.value as boolean);
                        await updateOption(targetScope, option.path, newValue);
                        await loadOptions();
                      } catch (err) {
                        error = err instanceof Error ? err.message : 'Failed to toggle option';
                      } finally {
                        loading = false;
                      }
                    }}
                  />
                {:else if option.valueType === 'number'}
                  <NumberOption {option} scope={targetScope} />
                {:else if option.valueType === 'string'}
                  <StringOption {option} scope={targetScope} />
                {/if}
              </div>
            {/each}
          </div>
        </section>
      </div>
    {:else if activeTab === 'general'}
      <div class="options-grid">
        {#each generalOptions as option (option.path)}
          <div class="option-wrapper" class:option-unset={!option.isSet}>
            {#if !option.isSet}
              <span class="unset-badge" title="Not configured in {targetScope} scope">Available</span>
            {/if}
            {#if option.valueType === 'string'}
              <StringOption {option} scope={targetScope} />
            {:else if option.valueType === 'number'}
              <NumberOption {option} scope={targetScope} />
            {:else if option.valueType === 'array'}
              <ArrayOption {option} scope={targetScope} />
            {:else if option.valueType === 'object'}
              <ObjectOption {option} scope={targetScope} />
            {:else if option.valueType === 'boolean'}
              <ToggleSwitch
                label={option.label}
                path={option.path}
                checked={option.value as boolean}
                disabled={loading}
                onToggle={async () => {
                  try {
                    // Toggle the value
                    const newValue = !(option.value as boolean);
                    await updateOption(targetScope, option.path, newValue);
                    // Reload to reflect changes
                    await loadOptions();
                  } catch (err) {
                    error = err instanceof Error ? err.message : 'Failed to toggle option';
                  }
                }}
              />
            {:else}
              <div class="simple-option">
                <span class="option-label">{option.label}</span>
                <code class="option-value">{JSON.stringify(option.value)}</code>
              </div>
            {/if}
          </div>
        {/each}
      </div>
    {/if}
  </div>

  <footer>
    <p class="help-text">
      Learn more: <a href="https://opencode.ai/docs/config/" target="_blank">OpenCode Config Docs</a>
    </p>
  </footer>
</main>

<style>
  :root {
    font-family: Inter, system-ui, Avenir, Helvetica, Arial, sans-serif;
    font-size: 16px;
    line-height: 24px;
    font-weight: 400;
    color: #0f0f0f;
    background-color: #f6f6f6;
    font-synthesis: none;
    text-rendering: optimizeLegibility;
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
    -webkit-text-size-adjust: 100%;
  }

  .container {
    max-width: 1200px;
    margin: 0 auto;
    padding: 2rem;
  }

  header {
    text-align: center;
    margin-bottom: 2rem;
  }

  h1 {
    font-size: 2rem;
    margin: 0;
    color: #1a1a1a;
  }

  .subtitle {
    color: #666;
    margin: 0.5rem 0 0 0;
  }

  .error {
    background-color: #fee;
    border: 1px solid #fcc;
    border-radius: 8px;
    padding: 1rem;
    margin-bottom: 1rem;
    color: #c00;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }

  .error-close {
    background: none;
    border: none;
    font-size: 1.5rem;
    cursor: pointer;
    color: #c00;
    padding: 0;
    width: 30px;
    height: 30px;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .controls {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 1rem;
    margin-bottom: 1.5rem;
    padding: 1rem;
    background: white;
    border-radius: 8px;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
  }

  .scope-selector {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex: 1;
  }

  .scope-selector label {
    font-weight: 500;
    color: #333;
  }

  .scope-selector select {
    flex: 1;
    padding: 0.5rem;
    border: 1px solid #ddd;
    border-radius: 6px;
    background: white;
    cursor: pointer;
    font-size: 0.9rem;
  }

  .scope-selector select:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .reload-btn {
    padding: 0.5rem 1rem;
    background-color: #396cd8;
    color: white;
    border: none;
    border-radius: 6px;
    cursor: pointer;
    font-weight: 500;
    transition: background-color 0.2s;
  }

  .reload-btn:hover:not(:disabled) {
    background-color: #2952a8;
  }

  .reload-btn:disabled {
    background-color: #ccc;
    cursor: not-allowed;
  }

  .tabs {
    display: flex;
    gap: 0.5rem;
    background: white;
    padding: 0.5rem;
    border-radius: 8px;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
    margin-bottom: 1.5rem;
    overflow-x: auto;
    overflow-y: hidden;
  }

  .tab {
    flex: 0 0 auto;
    min-width: 90px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.25rem;
    padding: 0.6rem 0.8rem;
    background: transparent;
    border: 2px solid transparent;
    border-radius: 6px;
    cursor: pointer;
    transition: all 0.2s;
    font-weight: 500;
    color: #666;
    white-space: nowrap;
  }

  .tab:hover {
    background: #f5f5f5;
  }

  .tab.active {
    background: #e3f2fd;
    border-color: #2196f3;
    color: #1976d2;
  }

  .tab-icon {
    font-size: 1.3rem;
  }

  .tab-label {
    font-size: 0.8rem;
  }

  .content {
    min-height: 400px;
    background: white;
    border-radius: 8px;
    padding: 1.5rem;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
  }

  .loading {
    text-align: center;
    padding: 3rem;
    color: #666;
    font-size: 1.1rem;
  }

  .empty-state {
    text-align: center;
    padding: 3rem;
    color: #666;
  }

  .empty-state p {
    margin: 0.5rem 0;
  }

  .hint {
    font-size: 0.9rem;
    color: #999;
  }

  .options-grid {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .simple-option {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 14px 16px;
    background: #f9f9f9;
    border: 1px solid #e0e0e0;
    border-radius: 8px;
  }

  .option-label {
    font-weight: 500;
    color: #333;
  }

  .option-value {
    font-family: 'Monaco', 'Menlo', 'Courier New', monospace;
    font-size: 13px;
    color: #666;
    background: white;
    padding: 4px 8px;
    border-radius: 4px;
    border: 1px solid #e0e0e0;
  }

  footer {
    margin-top: 2rem;
    text-align: center;
  }

  .help-text {
    color: #666;
    font-size: 0.9rem;
    margin: 0;
  }

  .help-text a {
    color: #396cd8;
    text-decoration: none;
  }

  .help-text a:hover {
    text-decoration: underline;
  }

  .simple-editor {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .simple-editor h2 {
    margin: 0;
    font-size: 1.5rem;
  }

  .simple-editor .hint {
    margin: 0;
    color: #666;
    font-size: 0.95rem;
  }

  .simple-editor .hint code {
    background: #f0f0f0;
    padding: 0.15rem 0.35rem;
    border-radius: 3px;
    font-family: 'Monaco', 'Menlo', monospace;
    font-size: 0.9em;
  }

  /* Experimental tab styling */
  .experimental-tab {
    display: flex;
    flex-direction: column;
    gap: 2rem;
  }

  .tab-header {
    margin-bottom: 1rem;
  }

  .tab-header h2 {
    margin: 0 0 0.5rem 0;
    font-size: 1.75rem;
  }

  .experimental-section {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    padding: 1.5rem;
    background: #f9f9f9;
    border: 1px solid #e0e0e0;
    border-radius: 8px;
  }

  .experimental-section h3 {
    margin: 0;
    font-size: 1.25rem;
    color: #333;
  }

  .section-hint {
    margin: 0;
    font-size: 0.9rem;
    color: #666;
  }

  .empty-hint {
    padding: 1rem;
    text-align: center;
    color: #999;
    font-style: italic;
  }

  /* Info and warning boxes */
  .info-box {
    padding: 1.5rem;
    background: #e3f2fd;
    border: 1px solid #90caf9;
    border-radius: 8px;
    margin-bottom: 1.5rem;
  }

  .info-box h3 {
    margin: 0 0 0.75rem 0;
    font-size: 1.1rem;
    color: #1976d2;
  }

  .info-box p {
    margin: 0.5rem 0;
    color: #555;
    line-height: 1.6;
  }

  .info-box ul {
    margin: 0.75rem 0;
    padding-left: 1.5rem;
    color: #555;
  }

  .info-box li {
    margin: 0.25rem 0;
  }

  .info-box code {
    background: #bbdefb;
    padding: 0.15rem 0.4rem;
    border-radius: 3px;
    font-family: 'Monaco', 'Menlo', monospace;
    font-size: 0.9em;
    color: #0d47a1;
  }

  .deprecation-warning {
    margin-bottom: 1.5rem;
  }

  .deprecation-warning h2 {
    margin: 0 0 1rem 0;
  }

  .warning-box {
    display: flex;
    gap: 1rem;
    padding: 1.5rem;
    background: #fff3e0;
    border: 2px solid #ffb74d;
    border-radius: 8px;
    align-items: flex-start;
  }

  .warning-icon {
    font-size: 1.5rem;
    flex-shrink: 0;
  }

  .warning-content {
    flex: 1;
  }

  .warning-content strong {
    display: block;
    margin-bottom: 0.5rem;
    color: #e65100;
  }

  .warning-content code {
    background: #ffe0b2;
    padding: 0.15rem 0.4rem;
    border-radius: 3px;
    font-family: 'Monaco', 'Menlo', monospace;
    font-size: 0.9em;
  }

  .link-button {
    margin-top: 0.75rem;
    padding: 0.5rem 1rem;
    background: #ff9800;
    color: white;
    border: none;
    border-radius: 6px;
    cursor: pointer;
    font-weight: 500;
    transition: background-color 0.2s;
  }

  .link-button:hover {
    background: #f57c00;
  }

  /* Unset options styling */
  .option-wrapper {
    position: relative;
  }

  .option-unset {
    opacity: 0.6;
    border: 2px dashed #d0d0d0;
    border-radius: 8px;
    padding: 0.5rem;
    background: #fafafa;
  }

  .unset-badge {
    position: absolute;
    top: 0.75rem;
    right: 0.75rem;
    padding: 0.25rem 0.65rem;
    background: #e3f2fd;
    color: #1976d2;
    border-radius: 12px;
    font-size: 0.75rem;
    font-weight: 600;
    z-index: 1;
    pointer-events: none;
  }

  /* Dark mode */
  @media (prefers-color-scheme: dark) {
    :root {
      color: #f6f6f6;
      background-color: #1a1a1a;
    }

    h1 {
      color: #f6f6f6;
    }

    .subtitle {
      color: #aaa;
    }

    .error {
      background-color: #4a1a1a;
      border-color: #8a2a2a;
      color: #ffaaaa;
    }

    .error-close {
      color: #ffaaaa;
    }

    .controls {
      background: #2a2a2a;
    }

    .scope-selector label {
      color: #e0e0e0;
    }

    .scope-selector select {
      background: #1e1e1e;
      border-color: #444;
      color: #e0e0e0;
    }

    .tabs {
      background: #2a2a2a;
    }

    .tab {
      color: #aaa;
    }

    .tab:hover {
      background: #333;
    }

    .tab.active {
      background: #1e3a5f;
      border-color: #64b5f6;
      color: #64b5f6;
    }

    .content {
      background: #2a2a2a;
    }

    .empty-state {
      color: #999;
    }

    .simple-option {
      background: #1e1e1e;
      border-color: #555;
    }

    .option-label {
      color: #e0e0e0;
    }

    .option-value {
      background: #1a1a1a;
      border-color: #555;
      color: #999;
    }

    .help-text {
      color: #aaa;
    }

    .help-text a {
      color: #6c9eff;
    }

    .option-unset {
      border-color: #444;
      background: #1e1e1e;
    }

    .unset-badge {
      background: #1e3a5f;
      color: #64b5f6;
    }

    .experimental-section {
      background: #1e1e1e;
      border-color: #444;
    }

    .experimental-section h3 {
      color: #e0e0e0;
    }

    .section-hint {
      color: #999;
    }

    .empty-hint {
      color: #666;
    }

    .info-box {
      background: #1e3a5f;
      border-color: #2c5f8d;
    }

    .info-box h3 {
      color: #64b5f6;
    }

    .info-box p,
    .info-box ul,
    .info-box li {
      color: #b3d9ff;
    }

    .info-box code {
      background: #2c5f8d;
      color: #90caf9;
    }

    .warning-box {
      background: #3e2723;
      border-color: #8d6e63;
    }

    .warning-content strong {
      color: #ffab91;
    }

    .warning-content code {
      background: #5d4037;
      color: #ffccbc;
    }

    .link-button {
      background: #ef6c00;
    }

    .link-button:hover {
      background: #d84315;
    }
  }
</style>
