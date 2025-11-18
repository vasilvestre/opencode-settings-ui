<script lang="ts">
  import { onMount } from 'svelte';
  import ToggleSwitch from '$lib/components/ToggleSwitch.svelte';
  import { getBooleanOptions, toggleOption } from '$lib/config-api';
  import type { BooleanOption } from '$lib/types';
  import type { ConfigScope } from '$lib/config-api';

  let options = $state<BooleanOption[]>([]);
  let error = $state<string | null>(null);
  let loading = $state(false);
  let targetScope = $state<ConfigScope>('global');
  let pendingChanges = $state<Map<string, boolean>>(new Map());

  async function loadOptions() {
    loading = true;
    error = null;
    try {
      options = await getBooleanOptions();
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    } finally {
      loading = false;
    }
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
    options: BooleanOption[];
  }

  let groupedOptions = $derived.by(() => {
    const groups: Record<string, OptionGroup> = {
      general: {
        title: 'General Settings',
        description: 'Core application behavior',
        options: []
      },
      sharing: {
        title: 'Sharing & Updates',
        description: 'Auto-sharing and update preferences',
        options: []
      },
      mcp: {
        title: 'MCP (Model Context Protocol)',
        description: 'MCP server and integration settings',
        options: []
      },
      tools: {
        title: 'Tools & Integrations',
        description: 'External tools and formatters',
        options: []
      },
      experimental: {
        title: 'Experimental Features',
        description: 'Beta and experimental functionality',
        options: []
      },
      other: {
        title: 'Other Settings',
        description: 'Additional configuration options',
        options: []
      }
    };

    // Categorize options based on path
    options.forEach(option => {
      const path = option.path.toLowerCase();
      
      if (path.includes('mcp')) {
        groups.mcp.options.push(option);
      } else if (path.includes('share') || path.includes('autoupdate')) {
        groups.sharing.options.push(option);
      } else if (path.includes('formatter') || path.includes('tool') || path.includes('lsp')) {
        groups.tools.options.push(option);
      } else if (path.includes('experimental')) {
        groups.experimental.options.push(option);
      } else if (path === 'snapshot' || path === 'autoshare' || path === 'autoupdate') {
        groups.sharing.options.push(option);
      } else {
        groups.other.options.push(option);
      }
    });

    // Return only groups that have options
    return Object.values(groups).filter(group => group.options.length > 0);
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
    
    <button class="reload-btn" onclick={loadOptions} disabled={loading}>
      {loading ? 'Loading...' : 'Reload Options'}
    </button>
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
                {#each group.options as option (option.path)}
                  <ToggleSwitch
                    label={option.label}
                    path={option.path}
                    checked={option.value}
                    disabled={loading}
                    onToggle={() => handleToggle(option)}
                  />
                {/each}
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
    max-width: 800px;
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
    margin-bottom: 1rem;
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
    grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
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
  }

  /* Responsive breakpoints */
  @media (min-width: 768px) {
    .groups-container {
      grid-template-columns: repeat(2, 1fr);
    }
  }

  @media (min-width: 1200px) {
    .groups-container {
      grid-template-columns: repeat(3, 1fr);
    }
  }

  @media (min-width: 1600px) {
    .groups-container {
      grid-template-columns: repeat(4, 1fr);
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

    .scope-selector label {
      color: #e0e0e0;
    }

    .scope-selector select {
      background: #1e1e1e;
      border-color: #444;
      color: #e0e0e0;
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
