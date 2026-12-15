<script lang="ts">
  import CliNode from '$lib/components/CliNode.svelte';
  import { branches, branchLabel, defaultValueFor, schemaType, valueMatchesBranch, type JsonSchema } from '$lib/cli-schema';

  interface Props {
    schema: JsonSchema;
    path: string;
    value: unknown;
    onChange: (value: unknown) => void;
  }

  let { schema, path, value, onChange }: Props = $props();

  let options = $derived(branches(schema));

  function inferIndex(currentValue: unknown, list: JsonSchema[]): number {
    if (currentValue === null || currentValue === undefined) return 0;
    if (typeof currentValue === 'string') {
      const enumIndex = list.findIndex(
        (b) => schemaType(b) === 'string' && Array.isArray(b.enum) && b.enum.includes(currentValue),
      );
      if (enumIndex >= 0) return enumIndex;
    }
    const match = list.findIndex((b) => valueMatchesBranch(currentValue, b));
    return match >= 0 ? match : 0;
  }

  let selected = $state(inferIndex(value, options));

  $effect(() => {
    if (selected < options.length) return;
    selected = inferIndex(value, options);
  });

  let currentBranch = $derived(selected >= 0 ? options[selected] : undefined);

  function handleBranchChange(event: Event) {
    const index = Number((event.currentTarget as HTMLSelectElement).value);
    selected = index;
    if (index < 0) {
      onChange(null);
      return;
    }
    onChange(defaultValueFor(options[index]));
  }
</script>

{#if options.length === 0}
  <div class="cli-null">
    <code>{path}</code> has no editable branch
  </div>
{:else if options.length === 1}
  <CliNode schema={options[0]} {path} {value} {onChange} />
{:else}
  <div class="cli-union">
    <div class="cli-union-head">
      <code>{path.split('.').pop()}</code>
      <select class="cli-select" value={String(selected)} onchange={handleBranchChange}>
        <option value="-1">(unset)</option>
        {#each options as branch, index}
          <option value={String(index)}>{branchLabel(branch)}</option>
        {/each}
      </select>
    </div>
    {#if currentBranch}
      <CliNode schema={currentBranch} {path} {value} {onChange} />
    {/if}
  </div>
{/if}

<style>
  .cli-union {
    border: 1px solid #e9ecef;
    border-radius: 4px;
    padding: 0.3rem;
    margin: 0.35rem 0;
  }

  .cli-union-head {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }

  .cli-select {
    padding: 0.2rem 0.35rem;
    border: 1px solid #ced4da;
    border-radius: 4px;
    font-size: 0.8rem;
  }

  .cli-null {
    color: #6c757d;
    font-size: 0.8rem;
  }
</style>
