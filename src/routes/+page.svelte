<script lang="ts">
  import { onMount } from 'svelte';
  import ToggleSwitch from '$lib/components/ToggleSwitch.svelte';
  import StringOption from '$lib/components/StringOption.svelte';
  import NumberOption from '$lib/components/NumberOption.svelte';
  import ArrayOption from '$lib/components/ArrayOption.svelte';
  import ObjectOption from '$lib/components/ObjectOption.svelte';
  import NonBooleanOption from '$lib/components/NonBooleanOption.svelte';
  import GenericCrudEditor from '$lib/components/GenericCrudEditor.svelte';
  import ReferencesEditor from '$lib/components/ReferencesEditor.svelte';
  import CliSettingsForm from '$lib/components/CliSettingsForm.svelte';
  import {
    agentSchema,
    commandSchema,
    providerSchema,
    mcpSchema,
    lspSchema,
    formatterSchema,
    pluginSchema,
    permissionRuleSchema,
    policyRuleSchema,
  } from '$lib/crud-schemas';
  import { getOptionsFromScope, getConfigPath, updateOption, getChecks, analyzeConfig, getModels, proposeFix, applyFix, getInventory } from '$lib/config-api';
  import type { ConfigOption, Finding } from '$lib/types';
  import type { ConfigScope, AnalyzeResult, FixProposal, Inventory } from '$lib/config-api';
  import { getFieldReference } from '$lib/reference';

  type Tab =
    | 'general'
    | 'agents'
    | 'commands'
    | 'permissions'
    | 'policies'
    | 'mcp'
    | 'providers'
    | 'plugins'
    | 'references'
    | 'skills'
    | 'instructions'
    | 'lsp'
    | 'watcher'
    | 'formatters'
    | 'experimental'
    | 'cli';

  const tabs: Array<{ id: Tab; icon: string; label: string }> = [
    { id: 'general', icon: '⚙️', label: 'General' },
    { id: 'agents', icon: '🤖', label: 'Agents' },
    { id: 'commands', icon: '💻', label: 'Commands' },
    { id: 'permissions', icon: '🔒', label: 'Permissions' },
    { id: 'policies', icon: '🛡️', label: 'Policies' },
    { id: 'mcp', icon: '🔌', label: 'MCP' },
    { id: 'providers', icon: '🌐', label: 'Providers' },
    { id: 'plugins', icon: '🧩', label: 'Plugins' },
    { id: 'references', icon: '📚', label: 'References' },
    { id: 'skills', icon: '🎯', label: 'Skills' },
    { id: 'instructions', icon: '📝', label: 'Instructions' },
    { id: 'lsp', icon: '🔧', label: 'LSP' },
    { id: 'watcher', icon: '👁️', label: 'Watcher' },
    { id: 'formatters', icon: '✨', label: 'Formatters' },
    { id: 'experimental', icon: '🧪', label: 'Experimental' },
    { id: 'cli', icon: '⌨️', label: 'CLI' },
  ];

  const tabRootKeys = new Set([
    'agents',
    'commands',
    'permissions',
    'policies',
    'mcp',
    'providers',
    'plugins',
    'references',
    'skills',
    'instructions',
    'lsp',
    'formatter',
    'watcher',
    'experimental',
  ]);

  let allOptions = $state<ConfigOption[]>([]);
  let error = $state<string | null>(null);
  let loading = $state(false);
  let targetScope = $state<ConfigScope>('global');
  let activeTab = $state<Tab>('general');
  let globalPath = $state<string>('~/.config/opencode/opencode.jsonc');
  let projectPath = $state<string>('./opencode.jsonc');
  let checks = $state<Finding[]>([]);
  let checksLoading = $state(false);
  let checksLoaded = $state(false);
  let checksError = $state<string | null>(null);
  let inventory = $state<Inventory | null>(null);
  let inventoryLoading = $state(false);
  let inventoryError = $state<string | null>(null);
  let readPackages = $state(false);
  const READ_PACKAGES_KEY = 'opencode-settings-ui:read-package-contents';

  function setReadPackages(value: boolean) {
    readPackages = value;
    try {
      localStorage.setItem(READ_PACKAGES_KEY, value ? '1' : '0');
    } catch {
      // Storage can be unavailable; the toggle still works for this session.
    }
  }
  let aiModels = $state<string[]>([]);
  let aiModel = $state('');
  let aiModelFree = $state('');
  let aiRunning = $state(false);
  let aiError = $state<string | null>(null);
  let aiResult = $state<AnalyzeResult | null>(null);
  let fixRunning = $state(false);
  let fixError = $state<string | null>(null);
  let fixApplyError = $state<string | null>(null);
  let fixApplying = $state(false);
  let fixProposal = $state<FixProposal | null>(null);

  async function loadAiModels() {
    try {
      const result = await getModels();
      aiModels = result.models;
    } catch {
      aiModels = [];
    }
  }

  async function runAiAnalysis() {
    aiRunning = true;
    aiError = null;
    aiResult = null;
    try {
      const model = aiModels.length > 0 ? aiModel : aiModelFree.trim();
      aiResult = await analyzeConfig(targetScope, model || undefined, { packages: readPackages });
    } catch (err) {
      aiError = err instanceof Error ? err.message : String(err);
    } finally {
      aiRunning = false;
    }
  }

  async function runFix(path?: string) {
    fixRunning = true;
    fixError = null;
    fixApplyError = null;
    fixProposal = null;
    try {
      const model = aiModels.length > 0 ? aiModel : aiModelFree.trim();
      fixProposal = await proposeFix(targetScope, model || undefined, path);
    } catch (err) {
      fixError = err instanceof Error ? err.message : String(err);
    } finally {
      fixRunning = false;
    }
  }

  async function applyFixProposal() {
    if (!fixProposal || !fixProposal.valid) return;
    fixApplying = true;
    fixApplyError = null;
    try {
      await applyFix(targetScope, fixProposal.after);
      fixProposal = null;
      await loadOptions(true);
      await loadChecks();
      await loadInventory();
    } catch (err) {
      fixApplyError = err instanceof Error ? err.message : String(err);
    } finally {
      fixApplying = false;
    }
  }

  function discardFix() {
    fixProposal = null;
    fixError = null;
    fixApplyError = null;
  }

  interface FixDiffLine {
    type: 'same' | 'add' | 'remove' | 'gap';
    line: string;
  }

  const fixDiffDisplay = $derived.by(() => {
    const proposal = fixProposal;
    if (!proposal) return [] as FixDiffLine[];
    const lines = proposal.diff;
    const keep = new Set<number>();
    lines.forEach((entry, index) => {
      if (entry.type !== 'same') {
        for (let i = Math.max(0, index - 1); i <= Math.min(lines.length - 1, index + 1); i += 1) {
          keep.add(i);
        }
      }
    });
    const out: FixDiffLine[] = [];
    let inGap = false;
    lines.forEach((entry, index) => {
      if (keep.has(index)) {
        inGap = false;
        out.push({ type: entry.type, line: entry.line });
      } else if (!inGap) {
        inGap = true;
        out.push({ type: 'gap', line: '...' });
      }
    });
    return out;
  });

  async function loadChecks() {
    checksLoading = true;
    checksError = null;
    try {
      const result = await getChecks(targetScope, { packages: readPackages });
      checks = result.findings;
      checksLoaded = true;
    } catch (err) {
      checksError = err instanceof Error ? err.message : String(err);
    } finally {
      checksLoading = false;
    }
  }

  async function loadInventory() {
    inventoryLoading = true;
    inventoryError = null;
    try {
      inventory = await getInventory(targetScope, { packages: readPackages });
    } catch (err) {
      inventoryError = err instanceof Error ? err.message : String(err);
    } finally {
      inventoryLoading = false;
    }
  }

  function isDeprecated(path: string): boolean {
    return getFieldReference('config', path)?.deprecated === true;
  }

  function findOption(path: string): ConfigOption | undefined {
    return allOptions.find((opt) => opt.path === path);
  }

  async function loadOptions(preserveScroll = false) {
    const scrollY = preserveScroll ? window.scrollY : 0;
    loading = true;
    error = null;
    try {
      allOptions = await getOptionsFromScope(targetScope);
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    } finally {
      loading = false;
      if (preserveScroll) {
        requestAnimationFrame(() => window.scrollTo(0, scrollY));
      }
    }
  }

  $effect(() => {
    void targetScope;
    loadOptions();
  });

  $effect(() => {
    void targetScope;
    void readPackages;
    loadChecks();
    loadInventory();
  });

  const severityGroups = $derived(
    (['error', 'warning', 'info'] as const)
      .map((severity) => ({
        severity,
        items: checks.filter((finding) => finding.severity === severity),
      }))
      .filter((group) => group.items.length > 0),
  );

  async function loadConfigPaths() {
    try {
      globalPath = await getConfigPath('global');
      projectPath = await getConfigPath('project');
    } catch (err) {
      console.error('Failed to load config paths:', err);
    }
  }

  onMount(() => {
    try {
      readPackages = localStorage.getItem(READ_PACKAGES_KEY) === '1';
    } catch {
      readPackages = false;
    }
    loadOptions();
    loadConfigPaths();
    loadAiModels();
  });

  const generalOptions = $derived(
    allOptions.filter((opt) => {
      if (opt.path.includes('.')) return false;
      if (opt.path === '$schema') return false;
      if (tabRootKeys.has(opt.path)) return false;
      return !isDeprecated(opt.path);
    }),
  );

  const experimentalOptions = $derived(
    allOptions.filter((opt) => {
      const parts = opt.path.split('.');
      return parts[0] === 'experimental' && parts.length === 2 && !isDeprecated(opt.path);
    }),
  );

  const agentsOption = $derived(findOption('agents'));
  const commandsOption = $derived(findOption('commands'));
  const permissionsOption = $derived(findOption('permissions'));
  const policiesOption = $derived(findOption('policies'));
  const providersOption = $derived(findOption('providers'));
  const pluginsOption = $derived(findOption('plugins'));
  const referencesOption = $derived(findOption('references'));
  const skillsOption = $derived(findOption('skills'));
  const instructionsOption = $derived(findOption('instructions'));
  const lspOption = $derived(findOption('lsp'));
  const formatterOption = $derived(findOption('formatter'));
  const watcherOption = $derived(findOption('watcher'));

  function mcpServers(): Record<string, unknown> {
    const serversOption = findOption('mcp.servers');
    if (serversOption && serversOption.value && typeof serversOption.value === 'object') {
      return serversOption.value as Record<string, unknown>;
    }
    const mcp = findOption('mcp');
    const value = mcp?.value;
    if (value && typeof value === 'object' && 'servers' in value) {
      const servers = (value as Record<string, unknown>).servers;
      if (servers && typeof servers === 'object') return servers as Record<string, unknown>;
    }
    return {};
  }

  async function handleToggle(option: ConfigOption) {
    try {
      const newValue = !(option.value as boolean);
      await updateOption(targetScope, option.path, newValue);
      allOptions = allOptions.map((opt) =>
        opt.path === option.path ? { ...opt, value: newValue } : opt,
      );
    } catch (err) {
      error = err instanceof Error ? err.message : 'Failed to toggle option';
    }
  }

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
      <button class="error-close" onclick={() => (error = null)}>×</button>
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

    <button class="reload-btn" onclick={() => loadOptions()} disabled={loading}>
      {loading ? 'Loading...' : 'Reload Options'}
    </button>
  </div>

  <section class="checks-panel" aria-label="Configuration checks">
    <div class="checks-header">
      <h2>Configuration checks</h2>
      <div class="checks-actions">
        <button
          class="checks-rerun"
          onclick={() => runFix()}
          disabled={fixRunning || checks.length === 0}
          title="Ask the selected model for path-based edits that fix the findings"
        >
          {fixRunning ? 'Analyzing...' : 'Fix with AI'}
        </button>
        <button class="checks-rerun" onclick={() => loadChecks()} disabled={checksLoading}>
          {checksLoading ? 'Checking...' : 'Re-run'}
        </button>
      </div>
    </div>
    {#if checksError}
      <p class="checks-error">{checksError}</p>
    {:else if checksLoading && !checksLoaded}
      <p class="checks-empty">Running checks...</p>
    {:else if checks.length === 0}
      <p class="checks-empty">No issues found</p>
    {:else}
      <div class="checks-groups">
        {#each severityGroups as group (group.severity)}
          <div class={`checks-group checks-${group.severity}`}>
            <h3>
              {group.severity === 'error' ? 'Errors' : group.severity === 'warning' ? 'Warnings' : 'Info'}
              ({group.items.length})
            </h3>
            <ul>
              {#each group.items as finding (`${finding.code}:${finding.path}:${finding.message}`)}
                <li>
                  <code class="finding-path">{finding.path}</code>
                  <span class="finding-message">{finding.message}</span>
                  {#if finding.severity !== 'info'}
                    <button
                      class="finding-fix"
                      onclick={() => runFix(finding.path)}
                      disabled={fixRunning}
                      aria-label={`Fix ${finding.path} with AI`}
                    >
                      Fix
                    </button>
                  {/if}
                </li>
              {/each}
            </ul>
          </div>
        {/each}
      </div>
    {/if}

    {#if fixRunning}
      <p class="checks-empty">Analyzing...</p>
    {/if}
    {#if fixError}
      <p class="checks-error">{fixError}</p>
    {/if}
    {#if fixProposal}
      <div class="fix-panel">
        {#if fixProposal.ops.length === 0}
          <p class="ai-note">{fixProposal.message || 'The model did not return a fix.'}</p>
          {#if fixProposal.rawText.trim() !== ''}
            <pre class="ai-raw">{fixProposal.rawText}</pre>
          {/if}
          <div class="fix-actions">
            <button class="fix-btn" onclick={discardFix}>Discard</button>
          </div>
        {:else}
          <h3>Proposed fix</h3>
          <p class="ai-note">
            {fixProposal.ops.length} operation{fixProposal.ops.length === 1 ? '' : 's'} proposed by
            {fixProposal.model || 'the default model'}. Nothing is written until you apply.
          </p>
          <div class="fix-diff">
            {#each fixDiffDisplay as entry, index (`${index}:${entry.type}`)}
              {#if entry.type === 'add'}
                <div class="diff-line diff-add">+ {entry.line}</div>
              {:else if entry.type === 'remove'}
                <div class="diff-line diff-remove">- {entry.line}</div>
              {:else if entry.type === 'gap'}
                <div class="diff-line diff-gap">...</div>
              {:else}
                <div class="diff-line diff-same">  {entry.line}</div>
              {/if}
            {/each}
          </div>
          {#if fixProposal.valid}
            <p class="checks-empty">Validation passed.</p>
          {:else}
            <p class="checks-error">Validation failed.</p>
            <ul class="fix-errors">
              {#each fixProposal.errors as message, index (`${index}:${message}`)}
                <li>{message}</li>
              {/each}
            </ul>
          {/if}
          {#if fixApplyError}
            <p class="checks-error">{fixApplyError}</p>
          {/if}
          <div class="fix-actions">
            <button
              class="checks-rerun"
              onclick={() => applyFixProposal()}
              disabled={!fixProposal.valid || fixApplying}
            >
              {fixApplying ? 'Applying...' : 'Apply'}
            </button>
            <button class="fix-btn" onclick={discardFix} disabled={fixApplying}>Discard</button>
          </div>
        {/if}
      </div>
    {/if}

    <div class="ai-section">
      <h3>Analyze with AI</h3>
      <p class="ai-note">
        The configuration is sent to the configured OpenCode model. Secret-like values are redacted before sending.
        Suggestions are display only and are never applied automatically.
      </p>
      <div class="ai-controls">
        {#if aiModels.length > 0}
          <select bind:value={aiModel} disabled={aiRunning} aria-label="Model">
            <option value="">Default</option>
            {#each aiModels as name (name)}
              <option value={name}>{name}</option>
            {/each}
          </select>
        {:else}
          <input
            type="text"
            bind:value={aiModelFree}
            placeholder="Model name (optional)"
            disabled={aiRunning}
            aria-label="Model name"
          />
        {/if}
        <button class="checks-rerun" onclick={() => runAiAnalysis()} disabled={aiRunning}>
          {aiRunning ? 'Analyzing...' : 'Analyze with AI'}
        </button>
      </div>
      {#if aiError}
        <p class="checks-error">{aiError}</p>
      {/if}
      {#if aiResult}
        {#if aiResult.suggestions.length > 0}
          <ul class="ai-results">
            {#each aiResult.suggestions as item, index (`${index}:${item.path}:${item.severity}`)}
              <li class={`ai-item ai-${item.severity}`}>
                <div class="ai-item-head">
                  <span class="ai-severity">{item.severity}</span>
                  <code class="finding-path">{item.path}</code>
                </div>
                <p class="ai-message">{item.message}</p>
                <p class="ai-suggestion">{item.suggestion}</p>
                {#if item.source}
                  {#if item.source.startsWith('http')}
                    <a class="ai-source-link" href={item.source} target="_blank" rel="noopener noreferrer">{item.source}</a>
                  {:else}
                    <span class="ai-source">{item.source}</span>
                  {/if}
                {/if}
              </li>
            {/each}
          </ul>
        {:else if aiResult.rawText.trim() !== ''}
          <pre class="ai-raw">{aiResult.rawText}</pre>
        {:else}
          <p class="checks-empty">No suggestions.</p>
        {/if}
      {/if}
    </div>
  </section>

  <section class="inventory-panel" aria-label="Prompt sources">
    <div class="checks-header">
      <h2>Prompt sources</h2>
      <div class="inventory-actions">
        <label class="inventory-package-toggle">
          <input
            type="checkbox"
            checked={readPackages}
            onchange={(event) => setReadPackages(event.currentTarget.checked)}
          />
          Read package contents
        </label>
        <button class="checks-rerun" onclick={() => loadInventory()} disabled={inventoryLoading}>
          {inventoryLoading ? 'Loading...' : 'Refresh'}
        </button>
      </div>
    </div>
    {#if inventoryError}
      <p class="checks-error">{inventoryError}</p>
    {:else if inventoryLoading && !inventory}
      <p class="checks-empty">Scanning prompt sources...</p>
    {:else if inventory}
      <div class="inventory-groups">
        <details class="inventory-group" open>
          <summary>Instructions ({inventory.instructions.length})</summary>
          {#if inventory.instructions.length === 0}
            <p class="inventory-empty">No instructions configured.</p>
          {:else}
            <ul>
              {#each inventory.instructions as item, index (`${index}:${item.resolved}`)}
                <li>
                  <code class="finding-path">{item.path}</code>
                  <span class={`inventory-badge ${item.exists ? 'badge-ok' : 'badge-missing'}`}>
                    {item.exists ? 'exists' : 'missing'}
                  </span>
                  {#if typeof item.size === 'number'}
                    <span class="inventory-meta">{item.size} bytes</span>
                  {/if}
                  <div class="inventory-resolved">{item.resolved}</div>
                </li>
              {/each}
            </ul>
          {/if}
        </details>

        <details class="inventory-group" open>
          <summary>References ({inventory.references.length})</summary>
          {#if inventory.references.length === 0}
            <p class="inventory-empty">No references configured.</p>
          {:else}
            <ul>
              {#each inventory.references as reference (`${reference.alias}:${reference.path ?? reference.repository ?? ''}`)}
                <li>
                  <code class="finding-path">{reference.alias}</code>
                  {#if reference.path}
                    <span class={`inventory-badge ${reference.exists ? 'badge-ok' : 'badge-missing'}`}>
                      {reference.exists ? 'exists' : 'missing'}
                    </span>
                    <div class="inventory-resolved">{reference.path}</div>
                  {:else if reference.repository}
                    <span class="inventory-meta">{reference.repository}{reference.branch ? ` @ ${reference.branch}` : ''}</span>
                  {/if}
                  {#if reference.description}
                    <div class="inventory-description">{reference.description}</div>
                  {/if}
                </li>
              {/each}
            </ul>
          {/if}
        </details>

        <details class="inventory-group" open>
          <summary>Plugins ({inventory.plugins.length})</summary>
          {#if inventory.plugins.length === 0}
            <p class="inventory-empty">No plugins found.</p>
          {:else}
            <ul>
              {#each inventory.plugins as plugin, index (`${index}:${plugin.id}:${plugin.entry}`)}
                <li>
                  <code class="finding-path">{plugin.id}</code>
                  {#each plugin.origins as origin (origin)}
                    <span class={`inventory-badge badge-${origin}`}>{origin}</span>
                  {/each}
                  {#if plugin.scanned}
                    <span class="inventory-badge badge-ok">scanned</span>
                  {:else if readPackages && plugin.origins.includes('configured') && !plugin.entry.startsWith('.') && !plugin.entry.startsWith('/') && !plugin.entry.startsWith('~')}
                    <span class="inventory-badge badge-missing">not found in cache</span>
                  {/if}
                  {#if plugin.hooks.context}
                    <span class="inventory-badge badge-hook">context per-request</span>
                  {/if}
                  {#if plugin.hooks.compaction}
                    <span class="inventory-badge badge-hook">compaction</span>
                  {/if}
                  {#if plugin.hooks.legacySystemTransform}
                    <span class="inventory-badge badge-hook">legacy transform</span>
                  {/if}
                  <div class="inventory-resolved">{plugin.resolvedEntry || plugin.entry}</div>
                  {#if plugin.injectedFiles.length > 0}
                    <div class="inventory-injected">
                      Injects:
                      {#each plugin.injectedFiles as file (file)}
                        <code>{file}</code>
                      {/each}
                    </div>
                  {/if}
                </li>
              {/each}
            </ul>
          {/if}
        </details>
      </div>

      <div class="inventory-guidance">
        <h3>How these fit together</h3>
        <ul>
          <li><code>instructions</code> and AGENTS.md are loaded once with the session context. Compaction can summarize them away.</li>
          <li>A plugin with a <code>context</code> hook adds text before every model request, so its text survives compaction. See the <a href="https://opencode.ai/v2/docs/build/plugins/server" target="_blank" rel="noopener noreferrer">plugin docs</a>.</li>
          <li><code>references</code> give a named directory and a description the agent sees. The agent reads files on demand with its tools (permission <code>external_directory</code>). See the <a href="https://opencode.ai/v2/docs/config" target="_blank" rel="noopener noreferrer">config docs</a>.</li>
        </ul>
      </div>
    {/if}
  </section>

  <nav class="tabs">
    {#each tabs as tab}
      <button
        class="tab"
        class:active={activeTab === tab.id}
        onclick={() => switchTab(tab.id)}
        type="button"
      >
        <span class="tab-icon">{tab.icon}</span>
        <span class="tab-label">{tab.label}</span>
      </button>
    {/each}
  </nav>

  {#snippet optionEditor(option: ConfigOption)}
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
          description={option.description}
          onToggle={() => handleToggle(option)}
        />
      {:else}
        <NonBooleanOption {option} />
      {/if}
    </div>
  {/snippet}

  <div class="content">
    {#if loading}
      <div class="loading">Loading configuration options...</div>
    {:else if activeTab === 'general'}
      <div class="options-grid">
        {#each generalOptions as option (option.path)}
          {@render optionEditor(option)}
        {/each}
      </div>
    {:else if activeTab === 'agents'}
      <GenericCrudEditor
        configKey="agents"
        scope={targetScope}
        items={(agentsOption?.value as Record<string, Record<string, unknown>>) ?? {}}
        itemLabel="Agent"
        itemLabelPlural="Agents"
        idField="name"
        schema={agentSchema}
        icon="🤖"
        emptyMessage="No agents configured yet."
        addButtonText="Add Agent"
        enabledField="disabled"
      />
    {:else if activeTab === 'commands'}
      <GenericCrudEditor
        configKey="commands"
        scope={targetScope}
        items={(commandsOption?.value as Record<string, Record<string, unknown>>) ?? {}}
        itemLabel="Command"
        itemLabelPlural="Commands"
        idField="name"
        schema={commandSchema}
        icon="💻"
        emptyMessage="No custom commands configured."
        addButtonText="Add Command"
      />
    {:else if activeTab === 'permissions'}
      <div class="simple-editor">
        {#if permissionsOption}
          <ArrayOption option={permissionsOption} scope={targetScope} itemType="object" />
        {:else}
          <p class="empty-hint">No permissions configuration available.</p>
        {/if}
      </div>
    {:else if activeTab === 'policies'}
      <div class="simple-editor">
        {#if policiesOption}
          <ArrayOption option={policiesOption} scope={targetScope} itemType="object" />
        {:else}
          <p class="empty-hint">No policies configuration available.</p>
        {/if}
      </div>
    {:else if activeTab === 'mcp'}
      <GenericCrudEditor
        configKey="mcp.servers"
        scope={targetScope}
        items={mcpServers()}
        itemLabel="MCP Server"
        itemLabelPlural="MCP Servers"
        schema={mcpSchema}
        icon="🔌"
        emptyMessage="No MCP servers configured yet."
        addButtonText="Add Server"
        enabledField="disabled"
      />
    {:else if activeTab === 'providers'}
      <GenericCrudEditor
        configKey="providers"
        scope={targetScope}
        items={(providersOption?.value as Record<string, Record<string, unknown>>) ?? {}}
        itemLabel="Provider"
        itemLabelPlural="Providers"
        idField="name"
        schema={providerSchema}
        icon="🌐"
        emptyMessage="No custom providers configured."
        addButtonText="Add Provider"
      />
    {:else if activeTab === 'plugins'}
      <div class="simple-editor">
        {#if pluginsOption}
          <ArrayOption option={pluginsOption} scope={targetScope} />
        {:else}
          <p class="empty-hint">No plugins option available.</p>
        {/if}
      </div>
    {:else if activeTab === 'references'}
      <div class="simple-editor">
        {#if referencesOption}
          <ReferencesEditor
            items={(referencesOption.value as Record<string, unknown>) ?? {}}
            scope={targetScope}
          />
        {:else}
          <p class="empty-hint">No references configured.</p>
        {/if}
      </div>
    {:else if activeTab === 'skills'}
      <div class="simple-editor">
        {#if skillsOption}
          {#if skillsOption.valueType === 'object'}
            <ObjectOption option={skillsOption} scope={targetScope} />
          {:else}
            <ArrayOption option={skillsOption} scope={targetScope} />
          {/if}
        {:else}
          <p class="empty-hint">No skills option available.</p>
        {/if}
      </div>
    {:else if activeTab === 'instructions'}
      <div class="simple-editor">
        {#if instructionsOption}
          <ArrayOption option={instructionsOption} scope={targetScope} />
        {:else}
          <p class="empty-hint">No instructions option available.</p>
        {/if}
      </div>
    {:else if activeTab === 'lsp'}
      {#if lspOption && typeof lspOption.value === 'boolean'}
        <div class="options-grid">
          {@render optionEditor(lspOption)}
        </div>
      {:else}
        <GenericCrudEditor
          configKey="lsp"
          scope={targetScope}
          items={(lspOption?.value as Record<string, Record<string, unknown>>) ?? {}}
          itemLabel="LSP Server"
          itemLabelPlural="LSP Servers"
          idField="name"
          schema={lspSchema}
          icon="🔧"
          emptyMessage="No LSP servers configured."
          addButtonText="Add LSP Server"
          enabledField="disabled"
        />
      {/if}
    {:else if activeTab === 'watcher'}
      <div class="simple-editor">
        {#if watcherOption}
          <ObjectOption option={watcherOption} scope={targetScope} />
        {:else}
          <p class="empty-hint">No watcher configuration available.</p>
        {/if}
      </div>
    {:else if activeTab === 'formatters'}
      {#if formatterOption && typeof formatterOption.value === 'boolean'}
        <div class="options-grid">
          {@render optionEditor(formatterOption)}
        </div>
      {:else}
        <GenericCrudEditor
          configKey="formatter"
          scope={targetScope}
          items={(formatterOption?.value as Record<string, Record<string, unknown>>) ?? {}}
          itemLabel="Formatter"
          itemLabelPlural="Formatters"
          schema={formatterSchema}
          icon="✨"
          emptyMessage="No formatters configured yet."
          addButtonText="Add Formatter"
          enabledField="disabled"
        />
      {/if}
    {:else if activeTab === 'experimental'}
      <div class="simple-editor">
        <div class="options-grid">
          {#each experimentalOptions as option (option.path)}
            {@render optionEditor(option)}
          {/each}
        </div>
      </div>
    {:else if activeTab === 'cli'}
      <CliSettingsForm />
    {/if}
  </div>

  <footer>
    <p class="help-text">
      Learn more: <a href="https://opencode.ai/docs/config/" target="_blank" rel="noopener noreferrer">OpenCode Config Docs</a>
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

  .checks-panel {
    background: white;
    border-radius: 8px;
    padding: 1rem 1.5rem;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
    margin-bottom: 1.5rem;
  }

  .inventory-panel {
    background: white;
    border-radius: 8px;
    padding: 1rem 1.5rem;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
    margin-bottom: 1.5rem;
  }

  .inventory-groups {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    margin-top: 0.75rem;
  }

  .inventory-group {
    border: 1px solid #e0e0e0;
    border-radius: 6px;
    padding: 0.5rem 0.75rem;
  }

  .inventory-group summary {
    cursor: pointer;
    font-weight: 500;
  }

  .inventory-group ul {
    margin: 0.5rem 0 0 0;
    padding-left: 1.25rem;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .inventory-group li {
    font-size: 0.9rem;
  }

  .inventory-empty {
    margin: 0.5rem 0 0 0;
    color: #666;
    font-size: 0.9rem;
  }

  .inventory-meta {
    color: #666;
    font-size: 0.85em;
    margin-left: 0.35rem;
  }

  .inventory-resolved {
    font-family: 'Monaco', 'Menlo', monospace;
    font-size: 0.8em;
    color: #666;
    word-break: break-all;
  }

  .inventory-description {
    font-size: 0.85em;
    color: #444;
  }

  .inventory-injected {
    font-size: 0.85em;
    color: #444;
    margin-top: 0.25rem;
  }

  .inventory-injected code {
    background: #f0f0f0;
    padding: 0.05rem 0.3rem;
    border-radius: 3px;
    margin-right: 0.25rem;
    word-break: break-all;
  }

  .inventory-badge {
    display: inline-block;
    font-size: 0.75rem;
    font-weight: 600;
    padding: 0.05rem 0.45rem;
    border-radius: 10px;
    margin-left: 0.3rem;
    background: #e0e0e0;
    color: #333;
  }

  .badge-ok,
  .badge-configured {
    background: #e3f2fd;
    color: #1565c0;
  }

  .badge-missing {
    background: #fdecea;
    color: #b71c1c;
  }

  .badge-discovered {
    background: #e8f5e9;
    color: #2e7d32;
  }

  .badge-hook {
    background: #fff3e0;
    color: #e65100;
  }

  .inventory-guidance {
    margin-top: 1rem;
    padding-top: 1rem;
    border-top: 1px solid #e0e0e0;
    font-size: 0.9rem;
  }

  .inventory-guidance h3 {
    margin: 0 0 0.35rem 0;
    font-size: 1rem;
  }

  .inventory-guidance ul {
    margin: 0;
    padding-left: 1.25rem;
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .inventory-guidance code {
    background: #f0f0f0;
    padding: 0.05rem 0.3rem;
    border-radius: 3px;
    font-family: 'Monaco', 'Menlo', monospace;
    font-size: 0.9em;
  }

  .inventory-guidance a {
    color: #396cd8;
  }

  .checks-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 1rem;
  }

  .checks-header h2 {
    margin: 0;
    font-size: 1.1rem;
  }

  .inventory-actions {
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }

  .inventory-package-toggle {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    cursor: pointer;
    font-size: 0.9rem;
  }

  .checks-rerun {
    padding: 0.4rem 0.9rem;
    background-color: #396cd8;
    color: white;
    border: none;
    border-radius: 6px;
    cursor: pointer;
    font-weight: 500;
  }

  .checks-rerun:disabled {
    background-color: #ccc;
    cursor: not-allowed;
  }

  .checks-empty {
    margin: 0.75rem 0 0 0;
    color: #2e7d32;
  }

  .checks-error {
    margin: 0.75rem 0 0 0;
    color: #c00;
  }

  .checks-groups {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    margin-top: 0.75rem;
  }

  .checks-group h3 {
    margin: 0 0 0.35rem 0;
    font-size: 0.9rem;
    text-transform: uppercase;
    letter-spacing: 0.03em;
  }

  .checks-error h3 {
    color: #c62828;
  }

  .checks-warning h3 {
    color: #e65100;
  }

  .checks-info h3 {
    color: #1565c0;
  }

  .checks-group ul {
    margin: 0;
    padding-left: 1.25rem;
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .checks-group li {
    font-size: 0.9rem;
  }

  .finding-path {
    font-family: 'Monaco', 'Menlo', monospace;
    font-size: 0.85em;
    background: #f0f0f0;
    padding: 0.05rem 0.3rem;
    border-radius: 3px;
    margin-right: 0.4rem;
  }

  .checks-actions {
    display: flex;
    gap: 0.5rem;
    align-items: center;
  }

  .finding-fix {
    margin-left: 0.4rem;
    padding: 0.1rem 0.45rem;
    font-size: 0.8rem;
    background-color: #396cd8;
    color: white;
    border: none;
    border-radius: 4px;
    cursor: pointer;
  }

  .finding-fix:disabled {
    background-color: #ccc;
    cursor: not-allowed;
  }

  .fix-panel {
    margin-top: 1rem;
    padding-top: 1rem;
    border-top: 1px solid #e0e0e0;
  }

  .fix-panel h3 {
    margin: 0 0 0.35rem 0;
    font-size: 1rem;
  }

  .fix-diff {
    margin: 0.5rem 0;
    max-height: 400px;
    overflow: auto;
    background: #fafafa;
    border: 1px solid #e0e0e0;
    border-radius: 6px;
    padding: 0.5rem;
    font-family: 'Monaco', 'Menlo', monospace;
    font-size: 0.8rem;
    line-height: 1.4;
  }

  .diff-line {
    white-space: pre;
  }

  .diff-add {
    background: #e6f4ea;
    color: #1b5e20;
  }

  .diff-remove {
    background: #fdecea;
    color: #b71c1c;
  }

  .diff-gap {
    color: #999;
  }

  .diff-same {
    color: #555;
  }

  .fix-errors {
    margin: 0.35rem 0;
    padding-left: 1.25rem;
    color: #c00;
    font-size: 0.9rem;
  }

  .fix-actions {
    display: flex;
    gap: 0.5rem;
    margin-top: 0.5rem;
  }

  .fix-btn {
    padding: 0.4rem 0.9rem;
    background: #eee;
    color: #333;
    border: 1px solid #ccc;
    border-radius: 6px;
    cursor: pointer;
    font-weight: 500;
  }

  .fix-btn:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }

  .ai-section {
    margin-top: 1rem;
    padding-top: 1rem;
    border-top: 1px solid #e0e0e0;
  }

  .ai-section h3 {
    margin: 0 0 0.35rem 0;
    font-size: 1rem;
  }

  .ai-note {
    margin: 0 0 0.75rem 0;
    font-size: 0.85rem;
    color: #666;
  }

  .ai-controls {
    display: flex;
    gap: 0.5rem;
    align-items: center;
  }

  .ai-controls select,
  .ai-controls input {
    flex: 1;
    padding: 0.4rem 0.5rem;
    border: 1px solid #ddd;
    border-radius: 6px;
    background: white;
    font-size: 0.9rem;
  }

  .ai-results {
    list-style: none;
    margin: 0.75rem 0 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  .ai-item {
    padding: 0.75rem;
    border: 1px solid #e0e0e0;
    border-radius: 6px;
    background: #f9f9f9;
  }

  .ai-item-head {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    margin-bottom: 0.35rem;
  }

  .ai-severity {
    font-size: 0.75rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.03em;
  }

  .ai-error .ai-severity {
    color: #c62828;
  }

  .ai-warning .ai-severity {
    color: #e65100;
  }

  .ai-info .ai-severity {
    color: #1565c0;
  }

  .ai-message,
  .ai-suggestion {
    margin: 0 0 0.25rem 0;
    font-size: 0.9rem;
  }

  .ai-suggestion {
    color: #333;
  }

  .ai-source,
  .ai-source-link {
    font-size: 0.8rem;
    color: #666;
    word-break: break-all;
  }

  .ai-source-link {
    color: #396cd8;
  }

  .ai-raw {
    margin: 0.75rem 0 0 0;
    padding: 0.75rem;
    background: #f0f0f0;
    border-radius: 6px;
    font-size: 0.8rem;
    white-space: pre-wrap;
    word-break: break-word;
    max-height: 300px;
    overflow: auto;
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

  /* Warning boxes (for mode/watcher tabs that don't use CRUD) */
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

    .ai-section {
      border-top-color: #444;
    }

    .ai-note {
      color: #aaa;
    }

    .ai-controls select,
    .ai-controls input {
      background: #1e1e1e;
      border-color: #444;
      color: #e0e0e0;
    }

    .ai-item {
      background: #1e1e1e;
      border-color: #444;
    }

    .ai-suggestion {
      color: #e0e0e0;
    }

    .ai-source,
    .ai-source-link {
      color: #aaa;
    }

    .ai-raw {
      background: #1a1a1a;
      color: #e0e0e0;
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
