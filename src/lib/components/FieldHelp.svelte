<script lang="ts">
  import { getFieldReference, getFieldSection, type ReferenceKind } from '$lib/reference';

  interface Props {
    path: string;
    kind?: ReferenceKind;
    description?: string;
    type?: string;
  }

  let { path, kind = 'config', description = '', type = '' }: Props = $props();
  let showSection = $state(false);

  let reference = $derived(getFieldReference(kind, path));
  let section = $derived(reference?.section ? getFieldSection(kind, reference.section) : null);
  let text = $derived(reference?.description || description);
  let resolvedType = $derived(reference?.type || type);
  let defaultValue = $derived(reference?.default);
  let hasDefault = $derived(defaultValue !== undefined && defaultValue !== null && defaultValue !== '');
  let enumValues = $derived(reference?.enum ?? []);
  let examples = $derived(reference?.examples ?? []);
  let deprecated = $derived(reference?.deprecated === true);
</script>

<div class="field-help">
  {#if deprecated}
    <span class="badge badge-deprecated">Deprecated</span>
  {/if}
  {#if text}
    <p class="help-description">{text}</p>
  {/if}
  <div class="help-meta">
    {#if resolvedType}
      <span class="meta-item"><strong>Type:</strong> <code>{resolvedType}</code></span>
    {/if}
    {#if hasDefault}
      <span class="meta-item"><strong>Default:</strong> <code>{JSON.stringify(defaultValue)}</code></span>
    {/if}
    {#if enumValues.length > 0}
      <span class="meta-item"><strong>Enum:</strong> {#each enumValues as value, index}<code>{value}</code>{#if index < enumValues.length - 1}, {/if}{/each}</span>
    {/if}
    {#if examples.length > 0}
      <span class="meta-item"><strong>Examples:</strong> {#each examples as value, index}<code>{value}</code>{#if index < examples.length - 1}, {/if}{/each}</span>
    {/if}
    {#if section}
      <span class="meta-item">
        <strong>Docs:</strong>
        <a href={section.url} target="_blank" rel="noopener noreferrer">{section.title}</a>
        {#if section.text}
          <button type="button" class="link-button" onclick={() => (showSection = !showSection)}>
            {showSection ? 'Hide' : 'Show'} section
          </button>
        {/if}
      </span>
    {/if}
  </div>
  {#if showSection && section?.text}
    <pre class="section-text">{section.text}</pre>
  {/if}
</div>

<style>
  .field-help {
    margin-top: 0.25rem;
    font-size: 0.8rem;
    line-height: 1.4;
  }

  .help-description {
    margin: 0 0 0.25rem;
    color: #6c757d;
  }

  .help-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    color: #6c757d;
  }

  .meta-item {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
  }

  .meta-item code {
    background: #e9ecef;
    padding: 0.05rem 0.3rem;
    border-radius: 3px;
  }

  .badge {
    display: inline-block;
    padding: 0.05rem 0.4rem;
    border-radius: 3px;
    font-size: 0.7rem;
    font-weight: 600;
    margin-bottom: 0.2rem;
  }

  .badge-deprecated {
    background: #f59e0b;
    color: #1f2937;
  }

  .link-button {
    background: none;
    border: none;
    padding: 0;
    color: #007bff;
    cursor: pointer;
    font-size: 0.8rem;
    text-decoration: underline;
  }

  .section-text {
    margin-top: 0.35rem;
    padding: 0.5rem;
    background: #e9ecef;
    border-radius: 4px;
    white-space: pre-wrap;
    font-family: inherit;
    font-size: 0.78rem;
    max-height: 14rem;
    overflow: auto;
  }
</style>
