<script lang="ts">
  import type { ConfigOption, ConfigValue, ConfigValueType } from '$lib/types';
  import { updateOption } from '$lib/config-api';
  import StringOption from './StringOption.svelte';
  import NumberOption from './NumberOption.svelte';
  import ArrayOption from './ArrayOption.svelte';
  import FieldHelp from '$lib/components/FieldHelp.svelte';
  
  let { 
    option, 
    scope = 'global',
    level = 0
  }: { 
    option: ConfigOption;
    scope?: 'global' | 'project' | 'custom';
    level?: number;
  } = $props();

  // Local state
  let isExpanded = $state(level === 0); // Top-level objects expanded by default
  let objectValue = $state<Record<string, unknown>>(
    typeof option.value === 'object' && option.value !== null && !Array.isArray(option.value)
      ? { ...option.value as Record<string, unknown> }
      : {}
  );
  let isAddingProperty = $state(false);
  let newPropertyKey = $state('');
  let newPropertyValue = $state('');
  let newPropertyType = $state<'string' | 'number' | 'boolean' | 'object'>('string');
  let error = $state('');

  // Convert object entries to ConfigOption array for rendering
  const properties = $derived(() => {
    return Object.entries(objectValue).map(([key, value]): ConfigOption => {
      const valueType = getValueType(value);
      return {
        path: `${option.path}.${key}`,
        label: formatLabel(key),
        value: value as ConfigValue,
        valueType,
        description: '',
        source: option.source,
        validation: {
          required: false
        },
        isSet: true // Object properties are always set if they exist
      };
    });
  });

  // Determine value type
  function getValueType(value: unknown): ConfigValueType {
    if (value === null) return 'null';
    if (typeof value === 'boolean') return 'boolean';
    if (typeof value === 'string') return 'string';
    if (typeof value === 'number') return 'number';
    if (Array.isArray(value)) return 'array';
    if (typeof value === 'object') return 'object';
    return 'string';
  }

  // Format key as label
  function formatLabel(key: string): string {
    return key
      .replace(/([A-Z])/g, ' $1')
      .replace(/[_-]/g, ' ')
      .trim()
      .split(' ')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  }

  // Toggle expansion
  function toggleExpand() {
    isExpanded = !isExpanded;
  }

  // Add new property
  async function handleAddProperty() {
    if (!newPropertyKey.trim()) {
      error = 'Property key is required';
      return;
    }

    if (objectValue[newPropertyKey] !== undefined) {
      error = 'Property already exists';
      return;
    }

    error = '';

    try {
      // Parse value based on type
      let parsedValue: unknown = newPropertyValue;
      
      if (newPropertyType === 'number') {
        parsedValue = parseFloat(newPropertyValue);
        if (isNaN(parsedValue as number)) {
          error = 'Must be a valid number';
          return;
        }
      } else if (newPropertyType === 'boolean') {
        parsedValue = newPropertyValue.toLowerCase() === 'true';
      } else if (newPropertyType === 'object') {
        try {
          parsedValue = JSON.parse(newPropertyValue);
        } catch {
          error = 'Must be valid JSON';
          return;
        }
      }

      // Update local state
      objectValue = {
        ...objectValue,
        [newPropertyKey]: parsedValue
      };

      // Save to backend
      const propertyPath = `${option.path}.${newPropertyKey}`;
      await updateOption(scope, propertyPath, parsedValue);

      // Reset form
      newPropertyKey = '';
      newPropertyValue = '';
      newPropertyType = 'string';
      isAddingProperty = false;
    } catch (err) {
      error = err instanceof Error ? err.message : 'Failed to add property';
    }
  }

  // Remove property
  async function handleRemoveProperty(key: string) {
    error = '';

    try {
      // Update local state
      const { [key]: _, ...rest } = objectValue;
      objectValue = rest;

      // Save to backend (set to null to remove)
      const propertyPath = `${option.path}.${key}`;
      await updateOption(scope, propertyPath, null);
    } catch (err) {
      error = err instanceof Error ? err.message : 'Failed to remove property';
    }
  }

  // Handle child property updates
  function handleChildUpdate(childPath: string, newValue: unknown) {
    // Extract the key from the child path
    const key = childPath.replace(`${option.path}.`, '').split('.')[0];
    
    // Update local state
    objectValue = {
      ...objectValue,
      [key]: newValue
    };
  }

  // Get property count
  const propertyCount = $derived(Object.keys(objectValue).length);

  // Indentation level for nested objects
  const indentStyle = $derived(`margin-left: ${level * 16}px`);
</script>

<div class="object-option" style={indentStyle}>
  <div class="header" onclick={toggleExpand} onkeydown={(e) => e.key === 'Enter' && toggleExpand()} role="button" tabindex="0">
    <button class="expand-btn" type="button" title={isExpanded ? 'Collapse' : 'Expand'}>
      {isExpanded ? '▼' : '▶'}
    </button>
    <div class="label-section">
      <span class="label">{option.label}</span>
      <span class="path">{option.path}</span>
      <FieldHelp path={option.path} description={option.description} type={option.valueType} />
      <span class="property-count">{propertyCount} {propertyCount === 1 ? 'property' : 'properties'}</span>
    </div>
    <button 
      class="add-property-btn" 
      onclick={(e) => { e.stopPropagation(); isAddingProperty = !isAddingProperty; }}
      type="button"
      title="Add property"
    >
      +
    </button>
  </div>

  {#if error}
    <div class="error-message">{error}</div>
  {/if}

  {#if isExpanded}
    <div class="properties-container">
      {#if isAddingProperty}
        <div class="add-property-form">
          <input
            class="property-key-input"
            type="text"
            bind:value={newPropertyKey}
            placeholder="Property key"
          />
          <select class="property-type-select" bind:value={newPropertyType}>
            <option value="string">String</option>
            <option value="number">Number</option>
            <option value="boolean">Boolean</option>
            <option value="object">Object (JSON)</option>
          </select>
          <input
            class="property-value-input"
            type="text"
            bind:value={newPropertyValue}
            placeholder="Value"
          />
          <button class="save-btn" onclick={handleAddProperty} type="button">✓</button>
          <button class="cancel-btn" onclick={() => { isAddingProperty = false; error = ''; }} type="button">✕</button>
        </div>
      {/if}

      {#each properties() as property (property.path)}
        <div class="property-item">
          <div class="property-header">
            <span class="property-key">{property.path.split('.').pop()}</span>
            <button 
              class="remove-btn" 
              onclick={() => handleRemoveProperty(property.path.split('.').pop() || '')}
              type="button"
              title="Remove property"
            >
              ✕
            </button>
          </div>
          
          {#if property.valueType === 'string'}
            <StringOption option={property} {scope} />
          {:else if property.valueType === 'number'}
            <NumberOption option={property} {scope} />
          {:else if property.valueType === 'array'}
            <ArrayOption option={property} {scope} />
          {:else if property.valueType === 'object'}
            <svelte:self option={property} {scope} level={level + 1} />
          {:else if property.valueType === 'boolean'}
            <div class="simple-property">
              <label class="checkbox-label">
                <input 
                  type="checkbox" 
                  checked={property.value as boolean}
                  onchange={async (e) => {
                    const target = e.target as HTMLInputElement;
                    await updateOption(scope, property.path, target.checked);
                    handleChildUpdate(property.path, target.checked);
                  }}
                />
                <span>{property.label}</span>
              </label>
            </div>
          {:else}
            <div class="simple-property">
              <code>{JSON.stringify(property.value)}</code>
            </div>
          {/if}
        </div>
      {/each}
    </div>
  {/if}
</div>

<style>
  .object-option {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px 14px;
    background: white;
    border: 1px solid #e0e0e0;
    border-radius: 8px;
    transition: all 0.2s ease;
  }

  .object-option:hover {
    border-color: #bdbdbd;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.05);
  }

  .header {
    display: flex;
    align-items: center;
    gap: 10px;
    cursor: pointer;
    user-select: none;
  }

  .expand-btn {
    background: none;
    border: none;
    cursor: pointer;
    font-size: 14px;
    color: #666;
    padding: 4px;
    transition: transform 0.2s;
    display: flex;
    align-items: center;
    justify-content: center;
    min-width: 20px;
  }

  .expand-btn:hover {
    color: #333;
  }

  .label-section {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .label {
    font-size: 15px;
    font-weight: 500;
    color: #1a1a1a;
  }

  .path {
    font-size: 11px;
    font-family: 'Monaco', 'Menlo', 'Courier New', monospace;
    color: #666;
  }

  .property-count {
    font-size: 11px;
    color: #999;
    font-weight: 500;
  }

  .add-property-btn {
    padding: 4px 10px;
    background: #4caf50;
    color: white;
    border: none;
    border-radius: 4px;
    cursor: pointer;
    font-size: 16px;
    font-weight: bold;
    transition: all 0.2s;
  }

  .add-property-btn:hover {
    background: #45a049;
  }

  .error-message {
    font-size: 12px;
    color: #d32f2f;
    padding: 6px 8px;
    background: #ffebee;
    border-radius: 4px;
  }

  .properties-container {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding-left: 24px;
    border-left: 2px solid #e0e0e0;
  }

  .add-property-form {
    display: flex;
    gap: 6px;
    align-items: center;
    padding: 8px;
    background: #f9f9f9;
    border: 1px solid #e0e0e0;
    border-radius: 6px;
  }

  .property-key-input,
  .property-value-input {
    flex: 1;
    padding: 6px 10px;
    font-size: 13px;
    font-family: 'Monaco', 'Menlo', 'Courier New', monospace;
    border: 1px solid #ccc;
    border-radius: 4px;
    background: white;
  }

  .property-key-input:focus,
  .property-value-input:focus {
    outline: none;
    border-color: #4caf50;
    box-shadow: 0 0 0 2px rgba(76, 175, 80, 0.1);
  }

  .property-type-select {
    padding: 6px 10px;
    font-size: 13px;
    border: 1px solid #ccc;
    border-radius: 4px;
    background: white;
    cursor: pointer;
  }

  .save-btn,
  .cancel-btn {
    padding: 6px 10px;
    border: 1px solid #ddd;
    border-radius: 4px;
    background: white;
    cursor: pointer;
    font-size: 14px;
    font-weight: bold;
    transition: all 0.2s;
  }

  .save-btn {
    color: #4caf50;
  }

  .save-btn:hover {
    background: #e8f5e9;
    border-color: #4caf50;
  }

  .cancel-btn {
    color: #f44336;
  }

  .cancel-btn:hover {
    background: #ffebee;
    border-color: #f44336;
  }

  .property-item {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px;
    background: #fafafa;
    border: 1px solid #e8e8e8;
    border-radius: 6px;
  }

  .property-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }

  .property-key {
    font-size: 13px;
    font-family: 'Monaco', 'Menlo', 'Courier New', monospace;
    font-weight: 600;
    color: #333;
  }

  .remove-btn {
    padding: 2px 8px;
    background: none;
    border: 1px solid #ddd;
    border-radius: 4px;
    color: #f44336;
    cursor: pointer;
    font-size: 12px;
    transition: all 0.2s;
  }

  .remove-btn:hover {
    background: #ffebee;
    border-color: #f44336;
  }

  .simple-property {
    padding: 6px 10px;
    background: white;
    border: 1px solid #e0e0e0;
    border-radius: 4px;
    font-family: 'Monaco', 'Menlo', 'Courier New', monospace;
    font-size: 13px;
  }

  .simple-property code {
    color: #666;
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

  /* Dark mode */
  @media (prefers-color-scheme: dark) {
    .object-option {
      background: #2a2a2a;
      border-color: #404040;
    }

    .object-option:hover {
      border-color: #555;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
    }

    .expand-btn {
      color: #999;
    }

    .expand-btn:hover {
      color: #e0e0e0;
    }

    .label {
      color: #e0e0e0;
    }

    .path,
    .property-count {
      color: #999;
    }

    .add-property-btn {
      background: #388e3c;
    }

    .add-property-btn:hover {
      background: #2e7d32;
    }

    .error-message {
      background: #4a1e1e;
      color: #f44336;
    }

    .properties-container {
      border-left-color: #404040;
    }

    .add-property-form {
      background: #1e1e1e;
      border-color: #555;
    }

    .property-key-input,
    .property-value-input,
    .property-type-select {
      background: #1a1a1a;
      border-color: #555;
      color: #e0e0e0;
    }

    .property-key-input:focus,
    .property-value-input:focus {
      border-color: #81c784;
      box-shadow: 0 0 0 2px rgba(129, 199, 132, 0.2);
    }

    .save-btn,
    .cancel-btn {
      background: #333;
      border-color: #555;
    }

    .save-btn {
      color: #81c784;
    }

    .save-btn:hover {
      background: #1e4a2e;
      border-color: #81c784;
    }

    .cancel-btn {
      color: #f44336;
    }

    .cancel-btn:hover {
      background: #4a1e1e;
      border-color: #f44336;
    }

    .property-item {
      background: #1e1e1e;
      border-color: #555;
    }

    .property-key {
      color: #e0e0e0;
    }

    .remove-btn {
      border-color: #555;
      background: #333;
    }

    .remove-btn:hover {
      background: #4a1e1e;
      border-color: #f44336;
    }

    .simple-property {
      background: #1a1a1a;
      border-color: #555;
    }

    .simple-property code {
      color: #999;
    }

    .checkbox-label span {
      color: #e0e0e0;
    }
  }
</style>
