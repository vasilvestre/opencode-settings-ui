<script lang="ts">
  import { onMount } from 'svelte';
  import ToggleSwitch from '$lib/components/ToggleSwitch.svelte';
  import StringOption from '$lib/components/StringOption.svelte';
  import NumberOption from '$lib/components/NumberOption.svelte';
  import ArrayOption from '$lib/components/ArrayOption.svelte';
  import ObjectOption from '$lib/components/ObjectOption.svelte';
  import McpServerEditor from '$lib/components/McpServerEditor.svelte';
  import NonBooleanOption from '$lib/components/NonBooleanOption.svelte';
  import { getBooleanOptions, getAllOptions, toggleOption } from '$lib/config-api';
  import type { BooleanOption, ConfigOption } from '$lib/types';
  import type { ConfigScope } from '$lib/config-api';

  let options = $state<BooleanOption[]>([]);
  let allOptions = $state<ConfigOption[]>([]);
  let error = $state<string | null>(null);
  let loading = $state(false);
  let targetScope = $state<ConfigScope>('global');
  let pendingChanges = $state<Map<string, boolean>>(new Map());
  let viewMode = $state<'boolean' | 'all'>('boolean');
  let searchQuery = $state('');

  async function loadOptions() {
    loading = true;
    error = null;
    try {
      if (viewMode === 'boolean') {
        options = await getBooleanOptions();
      } else {
        allOptions = await getAllOptions();
      }
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    } finally {
      loading = false;
    }
  }

  async function switchViewMode(mode: 'boolean' | 'all') {
    viewMode = mode;
    await loadOptions();
  }

  async function handleToggle(option: BooleanOption) {
    const currentValue = option.value;
    const newValue = !currentValue;
    
    // Track pending change
    pendingChanges.set(option.path, newValue);
    pendingChanges = pendingChanges; // Trigger reactivity
    
    // Optimistically update UI
    const idx = options.findIndex(o => o.path === option.path);
    if (idx !== -1) {
      options[idx].value = newValue;
      options = options; // Trigger reactivity
    }
    
    try {
      await toggleOption(targetScope, option.path, currentValue);
      // Remove from pending after successful save
      pendingChanges.delete(option.path);
      pendingChanges = pendingChanges;
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
      // Revert on error
      if (idx !== -1) {
        options[idx].value = currentValue;
        options = options;
      }
      pendingChanges.delete(option.path);
      pendingChanges = pendingChanges;
    }
  }

  async function discardChanges() {
    pendingChanges.clear();
    pendingChanges = pendingChanges;
    await loadOptions();
  }

  onMount(() => {
    loadOptions();
  });

  let hasChanges = $derived(pendingChanges.size > 0);

  // Track collapsed state for each group
  let collapsedGroups = $state<Set<string>>(new Set());

  function toggleCollapse(groupTitle: string) {
    if (collapsedGroups.has(groupTitle)) {
      collapsedGroups.delete(groupTitle);
      collapsedGroups = new Set(collapsedGroups); // Create new Set to trigger reactivity
    } else {
      collapsedGroups.add(groupTitle);
      collapsedGroups = new Set(collapsedGroups); // Create new Set to trigger reactivity
    }
  }

  // Group options by category
  interface OptionGroup {
    title: string;
    description: string;
    booleanOptions: BooleanOption[];
    allOptions: ConfigOption[];
  }

  // Filter options based on search query
  function matchesSearch(option: BooleanOption | ConfigOption): boolean {
    if (!searchQuery.trim()) return true;
    
    const query = searchQuery.toLowerCase();
    const label = option.label.toLowerCase();
    const path = option.path.toLowerCase();
    
    // Search in label and path
    if (label.includes(query) || path.includes(query)) return true;
    
    // For non-boolean options, also search in value
    if ('type' in option) {
      const valueStr = JSON.stringify(option.value).toLowerCase();
      if (valueStr.includes(query)) return true;
    }
    
    return false;
  }

  let groupedOptions = $derived.by(() => {
    const groups: Record<string, OptionGroup> = {
      general: {
        title: 'General Settings',
        description: 'Core application behavior',
        booleanOptions: [],
        allOptions: []
      },
      sharing: {
        title: 'Sharing & Updates',
        description: 'Auto-sharing and update preferences',
        booleanOptions: [],
        allOptions: []
      },
      mcp: {
        title: 'MCP (Model Context Protocol)',
        description: 'MCP server and integration settings',
        booleanOptions: [],
        allOptions: []
      },
      tools: {
        title: 'Tools & Integrations',
        description: 'External tools and formatters',
        booleanOptions: [],
        allOptions: []
      },
      experimental: {
        title: 'Experimental Features',
        description: 'Beta and experimental functionality',
        booleanOptions: [],
        allOptions: []
      },
      other: {
        title: 'Other Settings',
        description: 'Additional configuration options',
        booleanOptions: [],
        allOptions: []
      }
    };

    function categorizeByPath(path: string): keyof typeof groups {
      const lowerPath = path.toLowerCase();
      
      if (lowerPath.includes('mcp')) return 'mcp';
      if (lowerPath.includes('share') || lowerPath.includes('autoupdate')) return 'sharing';
      if (lowerPath.includes('formatter') || lowerPath.includes('tool') || lowerPath.includes('lsp')) return 'tools';
      if (lowerPath.includes('experimental')) return 'experimental';
      if (lowerPath === 'snapshot' || lowerPath === 'autoshare' || lowerPath === 'autoupdate') return 'sharing';
      return 'other';
    }

    // Filter function to exclude nested MCP paths (handled by McpServerEditor)
    function shouldIncludeOption(option: BooleanOption | ConfigOption): boolean {
      // Keep the top-level "mcp" option (will render McpServerEditor)
      // Exclude nested "mcp.servername" options (duplicates)
      if (option.path.startsWith('mcp.')) {
        return false;
      }
      return true;
    }

    // Categorize options based on current view mode and filter by search
    if (viewMode === 'boolean') {
      options.filter(matchesSearch).filter(shouldIncludeOption).forEach(option => {
        const category = categorizeByPath(option.path);
        groups[category].booleanOptions.push(option);
      });
    } else {
      allOptions.filter(matchesSearch).filter(shouldIncludeOption).forEach(option => {
        const category = categorizeByPath(option.path);
        groups[category].allOptions.push(option);
      });
    }

    // Return only groups that have options
    return Object.values(groups).filter(group => 
      viewMode === 'boolean' 
        ? group.booleanOptions.length > 0 
        : group.allOptions.length > 0
    );
  });
</script>

<main class="container">
  <header>
    <h1>OpenCode Settings</h1>
    <p class="subtitle">Toggle Configuration Options</p>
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
        <option value="global">Global (~/.config/opencode/opencode.json)</option>
        <option value="project">Project (./opencode.json)</option>
      </select>
    </div>

    <div class="view-mode-toggle">
      <button 
        class="view-mode-btn" 
        class:active={viewMode === 'boolean'}
        onclick={() => switchViewMode('boolean')}
        disabled={loading}
      >
        Toggles Only
      </button>
      <button 
        class="view-mode-btn" 
        class:active={viewMode === 'all'}
        onclick={() => switchViewMode('all')}
        disabled={loading}
      >
        All Options
      </button>
    </div>
    
    <button class="reload-btn" onclick={loadOptions} disabled={loading}>
      {loading ? 'Loading...' : 'Reload Options'}
    </button>
  </div>

  <div class="search-bar">
    <svg class="search-icon" width="20" height="20" viewBox="0 0 20 20" fill="none">
      <circle cx="8" cy="8" r="6" stroke="currentColor" stroke-width="2"/>
      <path d="M12.5 12.5L17 17" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
    </svg>
    <input 
      type="text" 
      class="search-input" 
      placeholder="Search settings by name, path, or value..."
      bind:value={searchQuery}
      disabled={loading}
    />
    {#if searchQuery}
      <button class="clear-search" onclick={() => searchQuery = ''} type="button">
        ×
      </button>
    {/if}
  </div>

  {#if hasChanges}
    <div class="changes-banner">
      <span>You have {pendingChanges.size} unsaved change{pendingChanges.size === 1 ? '' : 's'}</span>
      <button class="discard-btn" onclick={discardChanges}>Discard</button>
    </div>
  {/if}

  <div class="content">
    {#if loading}
      <div class="loading">Loading configuration options...</div>
    {:else if options.length === 0}
      <div class="empty">
        <p>No boolean configuration options found.</p>
        <p class="hint">Boolean options like <code>autoupdate</code>, <code>autoshare</code>, and <code>snapshot</code> will appear here.</p>
      </div>
    {:else}
      <div class="groups-container">
        {#each groupedOptions as group (group.title)}
          {@const isCollapsed = collapsedGroups.has(group.title)}
          <div class="option-group" class:collapsed={isCollapsed}>
            <button 
              class="group-header" 
              onclick={() => toggleCollapse(group.title)}
              type="button"
            >
              <div class="header-content">
                <h3>{group.title}</h3>
                <p class="group-description">{group.description}</p>
              </div>
              <div class="collapse-icon" class:rotated={isCollapsed}>
                <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
                  <path d="M5 7.5L10 12.5L15 7.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
              </div>
            </button>
            {#if !isCollapsed}
              <div class="options-grid">
                {#if viewMode === 'boolean'}
                  {#each group.booleanOptions as option (option.path)}
                    <ToggleSwitch
                      label={option.label}
                      path={option.path}
                      checked={option.value}
                      disabled={loading}
                      onToggle={() => handleToggle(option)}
                    />
                  {/each}
                {:else}
                  {#each group.allOptions as option (option.path)}
                    {#if option.path === 'mcp' && option.valueType === 'object'}
                      <McpServerEditor 
                        scope={targetScope} 
                        mcpServers={option.value as Record<string, unknown>}
                      />
                    {:else if option.valueType === 'string'}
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
                        onToggle={() => {
                          const boolOption: BooleanOption = {
                            path: option.path,
                            label: option.label,
                            value: option.value as boolean
                          };
                          handleToggle(boolOption);
                        }}
                      />
                    {:else}
                      <NonBooleanOption {option} />
                    {/if}
                  {/each}
                {/if}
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
    max-width: 1400px;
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
    margin-bottom: 0.75rem;
    padding: 1rem;
    background: white;
    border-radius: 8px;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
  }

  .search-bar {
    position: relative;
    margin-bottom: 1rem;
    display: flex;
    align-items: center;
    background: white;
    border: 2px solid #e0e0e0;
    border-radius: 8px;
    padding: 0.75rem 1rem;
    gap: 0.75rem;
    transition: border-color 0.2s;
  }

  .search-bar:focus-within {
    border-color: #396cd8;
  }

  .search-icon {
    color: #666;
    flex-shrink: 0;
  }

  .search-input {
    flex: 1;
    border: none;
    outline: none;
    font-size: 1rem;
    color: #1a1a1a;
    background: transparent;
  }

  .search-input::placeholder {
    color: #999;
  }

  .search-input:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .clear-search {
    background: none;
    border: none;
    font-size: 1.5rem;
    color: #666;
    cursor: pointer;
    padding: 0;
    width: 24px;
    height: 24px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 50%;
    transition: background-color 0.2s;
    flex-shrink: 0;
  }

  .clear-search:hover {
    background-color: #f0f0f0;
    color: #333;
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

  .view-mode-toggle {
    display: flex;
    gap: 0.25rem;
    background: #f0f0f0;
    padding: 0.25rem;
    border-radius: 6px;
  }

  .view-mode-btn {
    padding: 0.5rem 1rem;
    background: transparent;
    color: #666;
    border: none;
    border-radius: 4px;
    cursor: pointer;
    font-weight: 500;
    transition: all 0.2s;
    font-size: 0.9rem;
  }

  .view-mode-btn:hover:not(:disabled) {
    background: #e0e0e0;
    color: #333;
  }

  .view-mode-btn.active {
    background: white;
    color: #396cd8;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
  }

  .view-mode-btn:disabled {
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

  .changes-banner {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 0.75rem 1rem;
    background: #fff3cd;
    border: 1px solid #ffc107;
    border-radius: 6px;
    margin-bottom: 1rem;
    color: #856404;
    font-weight: 500;
  }

  .discard-btn {
    padding: 0.375rem 0.75rem;
    background: #856404;
    color: white;
    border: none;
    border-radius: 4px;
    cursor: pointer;
    font-size: 0.9rem;
    transition: background-color 0.2s;
  }

  .discard-btn:hover {
    background: #664d03;
  }

  .content {
    min-height: 300px;
  }

  .loading {
    text-align: center;
    padding: 3rem;
    color: #666;
    font-size: 1.1rem;
  }

  .empty {
    text-align: center;
    padding: 3rem;
    color: #666;
    background: white;
    border-radius: 8px;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
  }

  .empty p {
    margin: 0.5rem 0;
  }

  .hint {
    font-size: 0.9rem;
    color: #999;
  }

  code {
    background: #f0f0f0;
    padding: 0.2rem 0.4rem;
    border-radius: 3px;
    font-family: 'Monaco', 'Menlo', 'Ubuntu Mono', monospace;
    font-size: 0.85rem;
  }

  .groups-container {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(300px, 100%), 1fr));
    gap: 1.25rem;
    align-items: start;
  }

  .option-group {
    background: white;
    border-radius: 8px;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
    border: 1px solid #e0e0e0;
    transition: all 0.2s ease;
    height: fit-content;
    min-width: 0;
    overflow: hidden;
  }

  .option-group.collapsed {
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.08);
  }

  .group-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 1.25rem;
    background: none;
    border: none;
    width: 100%;
    text-align: left;
    cursor: pointer;
    transition: background-color 0.2s ease;
    border-bottom: 2px solid #f0f0f0;
  }

  .group-header:hover {
    background-color: #f8f8f8;
  }

  .option-group.collapsed .group-header {
    border-bottom: none;
  }

  .header-content {
    flex: 1;
  }

  .group-header h3 {
    margin: 0;
    font-size: 1.125rem;
    color: #1a1a1a;
    font-weight: 600;
  }

  .group-description {
    margin: 0.25rem 0 0 0;
    font-size: 0.8125rem;
    color: #666;
    line-height: 1.4;
  }

  .collapse-icon {
    flex-shrink: 0;
    color: #666;
    transition: transform 0.3s ease;
  }

  .collapse-icon.rotated {
    transform: rotate(-90deg);
  }

  .options-grid {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    padding: 1rem 1.25rem 1.25rem;
    min-width: 0;
  }

  /* Responsive breakpoints */
  @media (min-width: 768px) {
    .groups-container {
      grid-template-columns: repeat(2, 1fr);
    }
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

    .search-bar {
      background: #2a2a2a;
      border-color: #444;
    }

    .search-bar:focus-within {
      border-color: #6c9eff;
    }

    .search-icon {
      color: #999;
    }

    .search-input {
      color: #e0e0e0;
    }

    .search-input::placeholder {
      color: #666;
    }

    .clear-search {
      color: #999;
    }

    .clear-search:hover {
      background-color: #333;
      color: #e0e0e0;
    }

    .scope-selector label {
      color: #e0e0e0;
    }

    .scope-selector select {
      background: #1e1e1e;
      border-color: #444;
      color: #e0e0e0;
    }

    .view-mode-toggle {
      background: #1e1e1e;
    }

    .view-mode-btn {
      color: #aaa;
    }

    .view-mode-btn:hover:not(:disabled) {
      background: #333;
      color: #e0e0e0;
    }

    .view-mode-btn.active {
      background: #444;
      color: #6c9eff;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.5);
    }

    .empty {
      color: #999;
      background: #2a2a2a;
    }

    code {
      background: #1e1e1e;
      color: #e0e0e0;
    }

    .option-group {
      background: #2a2a2a;
      border-color: #444;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.5);
    }

    .option-group.collapsed {
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.3);
    }

    .group-header {
      border-bottom-color: #444;
    }

    .group-header:hover {
      background-color: #333;
    }

    .group-header h3 {
      color: #e0e0e0;
    }

    .group-description {
      color: #999;
    }

    .collapse-icon {
      color: #999;
    }

    .help-text {
      color: #aaa;
    }

    .help-text a {
      color: #6c9eff;
    }
  }
</style>
