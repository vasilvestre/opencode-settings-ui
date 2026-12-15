<script lang="ts">
  import { updateOption } from '$lib/config-api';
  import FieldHelp from '$lib/components/FieldHelp.svelte';

  interface Props {
    items?: Record<string, unknown>;
    scope?: 'global' | 'project' | 'custom';
  }

  let { items = {}, scope = 'global' }: Props = $props();

  interface Draft {
    id: number;
    alias: string;
    kind: 'local' | 'git';
    path: string;
    repository: string;
    branch: string;
    description: string;
    hidden: boolean;
  }

  let drafts = $state<Draft[]>([]);
  let error = $state('');
  let saving = $state(false);
  let dirty = $state(false);
  let nextId = 0;

  function toDraft(alias: string, raw: unknown): Draft | null {
    if (typeof raw === 'string') {
      const isLocal = raw.startsWith('.') || raw.startsWith('/') || raw.startsWith('~');
      return {
        id: nextId++,
        alias,
        kind: isLocal ? 'local' : 'git',
        path: isLocal ? raw : '',
        repository: isLocal ? '' : raw,
        branch: '',
        description: '',
        hidden: false,
      };
    }
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      const obj = raw as Record<string, unknown>;
      const hasPath = typeof obj.path === 'string';
      return {
        id: nextId++,
        alias,
        kind: hasPath ? 'local' : 'git',
        path: typeof obj.path === 'string' ? obj.path : '',
        repository: typeof obj.repository === 'string' ? obj.repository : '',
        branch: typeof obj.branch === 'string' ? obj.branch : '',
        description: typeof obj.description === 'string' ? obj.description : '',
        hidden: obj.hidden === true,
      };
    }
    return null;
  }

  $effect(() => {
    const parsed: Draft[] = [];
    for (const [alias, raw] of Object.entries(items)) {
      const draft = toDraft(alias, raw);
      if (draft) parsed.push(draft);
    }
    drafts = parsed;
    dirty = false;
  });

  function addReference() {
    let alias = 'reference';
    let counter = 1;
    while (drafts.some((draft) => draft.alias === alias)) {
      counter += 1;
      alias = `reference-${counter}`;
    }
    drafts = [
      ...drafts,
      {
        id: nextId++,
        alias,
        kind: 'local',
        path: '',
        repository: '',
        branch: '',
        description: '',
        hidden: false,
      },
    ];
    dirty = true;
  }

  function removeReference(id: number) {
    drafts = drafts.filter((draft) => draft.id !== id);
    dirty = true;
  }

  function buildConfig(): Record<string, unknown> | null {
    const result: Record<string, unknown> = {};
    for (const draft of drafts) {
      const alias = draft.alias.trim();
      if (alias === '') {
        error = 'Each reference needs an alias.';
        return null;
      }
      if (alias in result) {
        error = `The alias '${alias}' is used more than once.`;
        return null;
      }
      const entry: Record<string, unknown> = {};
      if (draft.kind === 'local') {
        const localPath = draft.path.trim();
        if (localPath === '') {
          error = `The reference '${alias}' needs a path.`;
          return null;
        }
        entry.path = localPath;
      } else {
        const repository = draft.repository.trim();
        if (repository === '') {
          error = `The reference '${alias}' needs a repository.`;
          return null;
        }
        entry.repository = repository;
        if (draft.branch.trim() !== '') entry.branch = draft.branch;
      }
      if (draft.description.trim() !== '') entry.description = draft.description;
      if (draft.hidden) entry.hidden = true;
      result[alias] = entry;
    }
    return result;
  }

  async function save() {
    error = '';
    const config = buildConfig();
    if (!config) return;
    saving = true;
    try {
      await updateOption(scope, 'references', config);
      dirty = false;
    } catch (err) {
      error = err instanceof Error ? err.message : 'Failed to save references';
    } finally {
      saving = false;
    }
  }
</script>

<div class="references-editor">
  <div class="header">
    <h2>📚 References</h2>
    <button class="btn-primary" type="button" onclick={addReference}>+ Add Reference</button>
  </div>

  {#if error}
    <div class="error-banner">{error}</div>
  {/if}

  {#if drafts.length === 0}
    <div class="empty-state">
      <p>No references configured yet.</p>
      <p class="empty-hint">Click "+ Add Reference" to create a local or Git reference.</p>
    </div>
  {:else}
    <div class="items-list">
      {#each drafts as draft (draft.id)}
        <div class="ref-card">
          <div class="ref-header">
            <div class="form-group alias-group">
              <label for={`ref-alias-${draft.id}`}>Alias</label>
              <input
                id={`ref-alias-${draft.id}`}
                type="text"
                class="input"
                bind:value={draft.alias}
                oninput={() => (dirty = true)}
              />
              <FieldHelp path="references.*" />
            </div>
            <div class="form-group type-group">
              <label for={`ref-type-${draft.id}`}>Type</label>
              <select
                id={`ref-type-${draft.id}`}
                class="input"
                bind:value={draft.kind}
                onchange={() => (dirty = true)}
              >
                <option value="local">Local</option>
                <option value="git">Git</option>
              </select>
            </div>
            <button
              class="btn-delete"
              type="button"
              onclick={() => removeReference(draft.id)}
              title="Delete reference"
            >
              Delete
            </button>
          </div>

          {#if draft.kind === 'local'}
            <div class="form-group">
              <label for={`ref-path-${draft.id}`}>Path</label>
              <input
                id={`ref-path-${draft.id}`}
                type="text"
                class="input"
                placeholder="./path/to/directory"
                bind:value={draft.path}
                oninput={() => (dirty = true)}
              />
              <FieldHelp path="references.*.path" />
            </div>
          {:else}
            <div class="form-group">
              <label for={`ref-repo-${draft.id}`}>Repository</label>
              <input
                id={`ref-repo-${draft.id}`}
                type="text"
                class="input"
                placeholder="owner/repository"
                bind:value={draft.repository}
                oninput={() => (dirty = true)}
              />
              <FieldHelp path="references.*.repository" />
            </div>
            <div class="form-group">
              <label for={`ref-branch-${draft.id}`}>Branch (optional)</label>
              <input
                id={`ref-branch-${draft.id}`}
                type="text"
                class="input"
                bind:value={draft.branch}
                oninput={() => (dirty = true)}
              />
              <FieldHelp path="references.*.branch" />
            </div>
          {/if}

          <div class="form-group">
            <label for={`ref-desc-${draft.id}`}>Description</label>
            <input
              id={`ref-desc-${draft.id}`}
              type="text"
              class="input"
              bind:value={draft.description}
              oninput={() => (dirty = true)}
            />
            <FieldHelp path="references.*.description" />
          </div>

          <div class="form-group">
            <label class="checkbox-container">
              <input
                type="checkbox"
                bind:checked={draft.hidden}
                onchange={() => (dirty = true)}
              />
              <span class="checkbox-label">Hidden</span>
            </label>
            <FieldHelp path="references.*.hidden" />
          </div>
        </div>
      {/each}
    </div>

    <div class="form-actions">
      <button class="btn-primary" type="button" onclick={save} disabled={saving || !dirty}>
        {saving ? 'Saving...' : 'Save References'}
      </button>
    </div>
  {/if}
</div>

<style>
  .references-editor {
    display: flex;
    flex-direction: column;
    gap: 1.5rem;
  }

  .header {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }

  .header h2 {
    margin: 0;
    font-size: 1.5rem;
  }

  .error-banner {
    background: #fee;
    color: #c00;
    padding: 0.75rem 1rem;
    border-radius: 4px;
    border: 1px solid #fcc;
  }

  .items-list {
    display: grid;
    gap: 1rem;
  }

  .ref-card {
    background: #f8f9fa;
    border: 1px solid #dee2e6;
    border-radius: 8px;
    padding: 1rem;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  .ref-header {
    display: flex;
    gap: 0.75rem;
    align-items: flex-start;
  }

  .alias-group {
    flex: 2;
  }

  .type-group {
    flex: 1;
  }

  .form-group {
    margin-bottom: 0.5rem;
  }

  .form-group label {
    display: block;
    font-weight: 600;
    margin-bottom: 0.4rem;
    color: #495057;
  }

  .input {
    width: 100%;
    padding: 0.5rem 0.75rem;
    border: 1px solid #ced4da;
    border-radius: 4px;
    font-family: inherit;
    font-size: 0.95rem;
  }

  .btn-primary,
  .btn-delete {
    padding: 0.5rem 1rem;
    border: none;
    border-radius: 4px;
    cursor: pointer;
    font-size: 0.95rem;
    font-weight: 500;
  }

  .btn-primary {
    background: #007bff;
    color: white;
  }

  .btn-primary:disabled {
    background: #b6d4fe;
    cursor: not-allowed;
  }

  .btn-delete {
    background: #f8d7da;
    color: #721c24;
    border: 1px solid #f5c6cb;
    align-self: center;
  }

  .empty-state {
    text-align: center;
    padding: 2rem 1rem;
    color: #6c757d;
  }

  .empty-hint {
    font-size: 0.9rem;
    color: #adb5bd;
  }

  .checkbox-container {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    cursor: pointer;
  }

  .checkbox-container input[type='checkbox'] {
    width: 1.25rem;
    height: 1.25rem;
    cursor: pointer;
  }

  .checkbox-label {
    font-weight: normal;
    cursor: pointer;
  }

  .form-actions {
    display: flex;
    gap: 0.75rem;
  }
</style>
