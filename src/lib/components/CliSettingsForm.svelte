<script lang="ts">
  import { onMount } from 'svelte';
  import { loadCliConfig, saveCliConfig } from '$lib/config-api';
  import CliField from '$lib/components/CliField.svelte';
  import { cliRootSchemas } from '$lib/cli-schema';

  let content = $state<Record<string, unknown>>({});
  let configPath = $state('');
  let loading = $state(true);
  let saving = $state(false);
  let dirty = $state(false);
  let error = $state('');
  let success = $state('');

  let rootEntries = Object.entries(cliRootSchemas).filter(([key]) => key !== '$schema');

  onMount(async () => {
    try {
      const result = await loadCliConfig();
      configPath = result.path;
      content = result.content ?? {};
    } catch (e) {
      error = e instanceof Error ? e.message : 'Failed to load cli.json';
    } finally {
      loading = false;
    }
  });

  function updateRoot(key: string, value: unknown) {
    const next = { ...content };
    if (value === null || value === undefined) delete next[key];
    else next[key] = value;
    content = next;
    dirty = true;
    success = '';
  }

  async function save() {
    saving = true;
    error = '';
    success = '';
    try {
      await saveCliConfig(content);
      dirty = false;
      success = 'Saved cli.json';
    } catch (e) {
      error = e instanceof Error ? e.message : 'Failed to save cli.json';
    } finally {
      saving = false;
    }
  }

  async function reload() {
    loading = true;
    error = '';
    try {
      const result = await loadCliConfig();
      configPath = result.path;
      content = result.content ?? {};
      dirty = false;
    } catch (e) {
      error = e instanceof Error ? e.message : 'Failed to load cli.json';
    } finally {
      loading = false;
    }
  }
</script>

<section class="cli-settings">
  <div class="cli-header">
    <div>
      <h2>CLI Configuration</h2>
      {#if configPath}
        <code class="cli-path">{configPath}</code>
      {/if}
    </div>
    <div class="cli-actions">
      <button type="button" onclick={reload} disabled={loading || saving}>Reload</button>
      <button type="button" class="primary" onclick={save} disabled={loading || saving || !dirty}>
        {saving ? 'Saving...' : 'Save cli.json'}
      </button>
    </div>
  </div>

  {#if error}
    <div class="cli-error">{error}</div>
  {/if}
  {#if success}
    <div class="cli-success">{success}</div>
  {/if}

  {#if loading}
    <p>Loading cli.json...</p>
  {:else}
    <div class="cli-roots">
      {#each rootEntries as [key, schema]}
        <div class="cli-root-card">
          <CliField schema={schema} path={key} value={content[key]} onChange={(value) => updateRoot(key, value)} />
        </div>
      {/each}
    </div>
  {/if}
</section>

<style>
  .cli-settings {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .cli-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 1rem;
    flex-wrap: wrap;
  }

  .cli-header h2 {
    margin: 0 0 0.25rem;
    font-size: 1.1rem;
  }

  .cli-path {
    font-size: 0.8rem;
    color: #6c757d;
  }

  .cli-actions {
    display: flex;
    gap: 0.5rem;
  }

  .cli-actions button {
    padding: 0.4rem 0.9rem;
    border-radius: 6px;
    border: 1px solid #ced4da;
    background: #fff;
    cursor: pointer;
  }

  .cli-actions button.primary {
    background: #007bff;
    border-color: #007bff;
    color: #fff;
  }

  .cli-actions button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .cli-roots {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  .cli-root-card {
    border: 1px solid #dee2e6;
    border-radius: 8px;
    padding: 0.75rem;
    background: #fff;
  }

  .cli-error {
    background: #f8d7da;
    color: #721c24;
    padding: 0.5rem 0.75rem;
    border-radius: 6px;
  }

  .cli-success {
    background: #d4edda;
    color: #155724;
    padding: 0.5rem 0.75rem;
    border-radius: 6px;
  }
</style>
