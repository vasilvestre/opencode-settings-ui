<script lang="ts">
  import FieldHelp from '$lib/components/FieldHelp.svelte';
  import CliField from '$lib/components/CliField.svelte';
  import CliJson from '$lib/components/CliJson.svelte';
  import { schemaType, defaultValueFor, type JsonSchema } from '$lib/cli-schema';

  interface Props {
    schema: JsonSchema;
    path: string;
    value: unknown;
    onChange: (value: unknown) => void;
  }

  let { schema, path, value, onChange }: Props = $props();

  let type = $derived(schemaType(schema));
  let label = $derived(path.split('.').pop() ?? path);
  let properties = $derived(Object.entries(schema.properties ?? {}));
  let isMap = $derived(
    type === 'object' && properties.length === 0 && typeof schema.additionalProperties === 'object',
  );
  let isRawObject = $derived(
    type === 'object' && properties.length === 0 && typeof schema.additionalProperties !== 'object',
  );
  let filter = $state('');
  let newKey = $state('');
  let filteredProperties = $derived(
    filter ? properties.filter(([key]) => key.toLowerCase().includes(filter.toLowerCase())) : properties,
  );
  let heavyObject = $derived(properties.length > 30);

  let objectValue = $derived(
    value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {},
  );
  let arrayValue = $derived(Array.isArray(value) ? value : []);
  let enumValues = $derived(Array.isArray(schema.enum) ? schema.enum : []);

  function updateProperty(key: string, childValue: unknown) {
    const next = { ...objectValue };
    if (childValue === null || childValue === undefined) delete next[key];
    else next[key] = childValue;
    onChange(next);
  }

  function addMapEntry() {
    const key = newKey.trim();
    if (!key) return;
    const schemaForValue = schema.additionalProperties as JsonSchema;
    onChange({ ...objectValue, [key]: defaultValueFor(schemaForValue) });
    newKey = '';
  }

  function deleteMapEntry(key: string) {
    const next = { ...objectValue };
    delete next[key];
    onChange(next);
  }

  function addArrayItem() {
    onChange([...arrayValue, defaultValueFor(schema.items ?? {})]);
  }

  function updateArrayItem(index: number, itemValue: unknown) {
    const next = [...arrayValue];
    next[index] = itemValue;
    onChange(next);
  }

  function removeArrayItem(index: number) {
    onChange(arrayValue.filter((_, i) => i !== index));
  }

  function handleStringInput(event: Event) {
    const raw = (event.currentTarget as HTMLInputElement | HTMLTextAreaElement).value;
    onChange(raw === '' ? null : raw);
  }

  function handleNumberInput(event: Event) {
    const raw = (event.currentTarget as HTMLInputElement).value;
    if (raw === '') {
      onChange(null);
      return;
    }
    const num = Number(raw);
    if (!Number.isNaN(num)) onChange(num);
  }

  function handleBooleanSelect(event: Event) {
    const raw = (event.currentTarget as HTMLSelectElement).value;
    onChange(raw === 'unset' ? null : raw === 'true');
  }
</script>

<div class="cli-node" class:nested={path.includes('.')}>
  <div class="cli-label">
    <code>{label}</code>
    <FieldHelp kind="cli" path={path} description={schema.description ?? ''} />
  </div>

  {#if type === 'boolean'}
    <select class="cli-select" value={value === true ? 'true' : value === false ? 'false' : 'unset'} onchange={handleBooleanSelect}>
      <option value="unset">(unset)</option>
      <option value="true">true</option>
      <option value="false">false</option>
    </select>
  {:else if type === 'number' || type === 'integer'}
    <input
      class="cli-input"
      type="number"
      value={value === null || value === undefined ? '' : String(value)}
      min={schema.minimum}
      max={schema.maximum}
      onchange={handleNumberInput}
    />
  {:else if type === 'string' && enumValues.length > 0}
    <select
      class="cli-select"
      value={value === null || value === undefined ? '' : String(value)}
      onchange={(event) => {
        const raw = (event.currentTarget as HTMLSelectElement).value;
        onChange(raw === '' ? null : raw);
      }}
    >
      <option value="">(unset)</option>
      {#each enumValues as enumValue}
        <option value={String(enumValue)}>{String(enumValue)}</option>
      {/each}
    </select>
  {:else if type === 'string'}
    <input
      class="cli-input"
      type="text"
      value={value === null || value === undefined ? '' : String(value)}
      onchange={handleStringInput}
    />
  {:else if type === 'array'}
    <div class="cli-children">
      {#each arrayValue as item, index}
        <div class="cli-array-item">
          <CliField
            schema={schema.items ?? {}}
            path={`${path}.*`}
            value={item}
            onChange={(v) => updateArrayItem(index, v)}
          />
          <button type="button" class="danger-button" onclick={() => removeArrayItem(index)}>Remove</button>
        </div>
      {/each}
      <button type="button" class="add-button" onclick={addArrayItem}>Add item</button>
    </div>
  {:else if isMap}
    <div class="cli-children">
      {#each Object.entries(objectValue) as [key, childValue]}
        <div class="cli-map-item">
          <CliField
            schema={schema.additionalProperties as JsonSchema}
            path={`${path}.${key}`}
            value={childValue}
            onChange={(v) => updateProperty(key, v)}
          />
          <button type="button" class="danger-button" onclick={() => deleteMapEntry(key)}>Remove</button>
        </div>
      {/each}
      <div class="cli-add-map">
        <input class="cli-input" type="text" placeholder="Key" bind:value={newKey} />
        <button type="button" class="add-button" onclick={addMapEntry}>Add key</button>
      </div>
    </div>
  {:else if type === 'object' && !isRawObject}
    <div class="cli-children">
      {#if heavyObject}
        <input
          class="cli-input filter-input"
          type="text"
          placeholder={`Filter ${properties.length} keys`}
          bind:value={filter}
        />
      {/if}
      {#each heavyObject ? filteredProperties : properties as [key, childSchema]}
        <CliField
          schema={childSchema}
          path={`${path}.${key}`}
          value={objectValue[key]}
          onChange={(v) => updateProperty(key, v)}
        />
      {/each}
      {#if heavyObject && filteredProperties.length === 0}
        <span class="cli-hint">No matching keys</span>
      {/if}
    </div>
  {:else if isRawObject || type === 'object'}
    <CliJson {value} {onChange} />
  {:else}
    <CliJson {value} {onChange} />
  {/if}
</div>

<style>
  .cli-node {
    margin: 0.35rem 0;
  }

  .cli-node.nested {
    border-left: 2px solid #dee2e6;
    padding-left: 0.6rem;
  }

  .cli-label {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    flex-wrap: wrap;
  }

  .cli-label code {
    font-weight: 600;
  }

  .cli-children {
    margin-left: 0.5rem;
    margin-top: 0.25rem;
  }

  .cli-array-item,
  .cli-map-item {
    border: 1px solid #e9ecef;
    border-radius: 4px;
    padding: 0.35rem;
    margin-bottom: 0.35rem;
  }

  .cli-add-map {
    display: flex;
    gap: 0.35rem;
    align-items: center;
  }

  .cli-input,
  .cli-select {
    padding: 0.25rem 0.4rem;
    border: 1px solid #ced4da;
    border-radius: 4px;
    font-size: 0.85rem;
  }

  .filter-input {
    margin-bottom: 0.35rem;
  }

  .cli-hint {
    color: #6c757d;
    font-size: 0.8rem;
  }

  .add-button,
  .danger-button {
    padding: 0.15rem 0.5rem;
    border: 1px solid #ced4da;
    border-radius: 4px;
    background: #f8f9fa;
    cursor: pointer;
    font-size: 0.78rem;
  }

  .danger-button {
    color: #dc3545;
    border-color: #f5c2c7;
  }
</style>
