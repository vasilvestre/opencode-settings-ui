<script lang="ts">
  import type { ConfigOption } from '$lib/types';
  import { addArrayItem, removeArrayItem, reorderArrayItem } from '$lib/config-api';
  import FieldHelp from '$lib/components/FieldHelp.svelte';
  
  let { 
    option, 
    scope = 'global',
    itemType: forcedItemType = undefined
  }: { 
    option: ConfigOption;
    scope?: 'global' | 'project' | 'custom';
    itemType?: 'string' | 'number' | 'boolean' | 'object';
  } = $props();

  // Local state
  let items = $state<unknown[]>(Array.isArray(option.value) ? [...option.value] : []);
  let newItemValue = $state('');
  let error = $state('');
  let isAdding = $state(false);
  let editingIndex = $state<number | null>(null);
  let editValue = $state('');

  // Determine item type (assume homogeneous arrays)
  const itemType = $derived(() => {
    if (forcedItemType) return forcedItemType;
    if (items.length === 0) return 'string';
    const first = items[0];
    if (typeof first === 'string') return 'string';
    if (typeof first === 'number') return 'number';
    if (typeof first === 'boolean') return 'boolean';
    if (typeof first === 'object' && first !== null) return 'object';
    return 'string';
  });

  function parseItem(raw: string): { ok: true; value: unknown } | { ok: false; error: string } {
    const type = itemType();
    if (type === 'number') {
      const num = parseFloat(raw);
      return isNaN(num) ? { ok: false, error: 'Must be a valid number' } : { ok: true, value: num };
    }
    if (type === 'boolean') return { ok: true, value: raw.toLowerCase() === 'true' };
    if (type === 'object') {
      try {
        return { ok: true, value: JSON.parse(raw) };
      } catch {
        return { ok: false, error: 'Must be valid JSON' };
      }
    }
    return { ok: true, value: raw };
  }

  // Format item for display
  function formatItem(item: unknown): string {
    if (typeof item === 'string') return item;
    return JSON.stringify(item);
  }

  // Add new item
  async function handleAdd() {
    if (!newItemValue.trim()) return;

    error = '';
    isAdding = true;

    try {
      const parsed = parseItem(newItemValue);
      if (!parsed.ok) {
        error = parsed.error;
        return;
      }
      const parsedValue = parsed.value;

      await addArrayItem(scope, option.path, parsedValue);
      
      // Update local state
      items = [...items, parsedValue];
      newItemValue = '';
    } catch (err) {
      error = err instanceof Error ? err.message : 'Failed to add item';
    } finally {
      isAdding = false;
    }
  }

  // Remove item
  async function handleRemove(index: number) {
    error = '';

    try {
      await removeArrayItem(scope, option.path, index);
      
      // Update local state
      items = items.filter((_, i) => i !== index);
    } catch (err) {
      error = err instanceof Error ? err.message : 'Failed to remove item';
    }
  }

  // Move item up
  async function handleMoveUp(index: number) {
    if (index === 0) return;

    error = '';

    try {
      await reorderArrayItem(scope, option.path, index, index - 1);
      
      // Update local state
      const newItems = [...items];
      [newItems[index], newItems[index - 1]] = [newItems[index - 1], newItems[index]];
      items = newItems;
    } catch (err) {
      error = err instanceof Error ? err.message : 'Failed to reorder item';
    }
  }

  // Move item down
  async function handleMoveDown(index: number) {
    if (index === items.length - 1) return;

    error = '';

    try {
      await reorderArrayItem(scope, option.path, index, index + 1);
      
      // Update local state
      const newItems = [...items];
      [newItems[index], newItems[index + 1]] = [newItems[index + 1], newItems[index]];
      items = newItems;
    } catch (err) {
      error = err instanceof Error ? err.message : 'Failed to reorder item';
    }
  }

  // Start editing item
  function startEdit(index: number) {
    editingIndex = index;
    editValue = formatItem(items[index]);
  }

  // Cancel editing
  function cancelEdit() {
    editingIndex = null;
    editValue = '';
  }

  // Save edited item
  async function saveEdit(index: number) {
    if (!editValue.trim()) return;

    error = '';

    try {
      const parsed = parseItem(editValue);
      if (!parsed.ok) {
        error = parsed.error;
        return;
      }
      const parsedValue = parsed.value;

      // Remove old item and add new one at same position
      await removeArrayItem(scope, option.path, index);
      await addArrayItem(scope, option.path, parsedValue, index);
      
      // Update local state
      const newItems = [...items];
      newItems[index] = parsedValue;
      items = newItems;
      
      editingIndex = null;
      editValue = '';
    } catch (err) {
      error = err instanceof Error ? err.message : 'Failed to update item';
    }
  }

  // Handle enter key
  function handleKeydown(event: KeyboardEvent, action: () => void) {
    if (event.key === 'Enter') {
      action();
    } else if (event.key === 'Escape' && editingIndex !== null) {
      cancelEdit();
    }
  }
</script>

<div class="array-option">
  <div class="label-section">
    <span class="label">{option.label}</span>
    <span class="path">{option.path}</span>
    <FieldHelp path={option.path} description={option.description} type={option.valueType} />
    <span class="item-count">{items.length} item{items.length !== 1 ? 's' : ''}</span>
  </div>

  {#if error}
    <div class="error-message">{error}</div>
  {/if}

  <div class="items-list">
    {#each items as item, index (index)}
      <div class="array-item">
        <div class="item-controls">
          <button
            class="control-btn move-btn"
            onclick={() => handleMoveUp(index)}
            disabled={index === 0}
            title="Move up"
            type="button"
          >
            ↑
          </button>
          <button
            class="control-btn move-btn"
            onclick={() => handleMoveDown(index)}
            disabled={index === items.length - 1}
            title="Move down"
            type="button"
          >
            ↓
          </button>
        </div>

        {#if editingIndex === index}
          <input
            class="item-edit-input"
            type="text"
            bind:value={editValue}
            onkeydown={(e) => handleKeydown(e, () => saveEdit(index))}
          />
          <button
            class="control-btn save-btn"
            onclick={() => saveEdit(index)}
            type="button"
          >
            ✓
          </button>
          <button
            class="control-btn cancel-btn"
            onclick={cancelEdit}
            type="button"
          >
            ✕
          </button>
        {:else}
          <button 
            class="item-value" 
            onclick={() => startEdit(index)}
            onkeydown={(e) => e.key === 'Enter' && startEdit(index)}
            type="button"
            title="Click to edit"
          >
            {formatItem(item)}
          </button>
          <button
            class="control-btn edit-btn"
            onclick={() => startEdit(index)}
            title="Edit"
            type="button"
          >
            ✎
          </button>
          <button
            class="control-btn delete-btn"
            onclick={() => handleRemove(index)}
            title="Delete"
            type="button"
          >
            🗑
          </button>
        {/if}
      </div>
    {/each}
  </div>

  <div class="add-item-section">
    <input
      class="add-input"
      type="text"
      bind:value={newItemValue}
      placeholder={`Add new ${itemType()} item...`}
      onkeydown={(e) => handleKeydown(e, handleAdd)}
      disabled={isAdding}
    />
    <button
      class="add-btn"
      onclick={handleAdd}
      disabled={isAdding || !newItemValue.trim()}
      type="button"
    >
      {isAdding ? 'Adding...' : 'Add'}
    </button>
  </div>

  {#if option.validation.minLength || option.validation.maxLength}
    <div class="hint">
      {#if option.validation.minLength && option.validation.maxLength}
        Length: {option.validation.minLength}-{option.validation.maxLength} items
      {:else if option.validation.minLength}
        Minimum: {option.validation.minLength} items
      {:else if option.validation.maxLength}
        Maximum: {option.validation.maxLength} items
      {/if}
    </div>
  {/if}
</div>

<style>
  .array-option {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 14px 16px;
    background: white;
    border: 1px solid #e0e0e0;
    border-radius: 8px;
    transition: all 0.2s ease;
  }

  .array-option:hover {
    border-color: #bdbdbd;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.05);
  }

  .label-section {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .label {
    font-size: 15px;
    font-weight: 500;
    color: #1a1a1a;
  }

  .path {
    font-size: 12px;
    font-family: 'Monaco', 'Menlo', 'Courier New', monospace;
    color: #666;
  }

  .description {
    font-size: 13px;
    color: #666;
    line-height: 1.4;
  }

  .item-count {
    font-size: 11px;
    color: #999;
    font-weight: 500;
  }

  .error-message {
    font-size: 12px;
    color: #d32f2f;
    padding: 6px 8px;
    background: #ffebee;
    border-radius: 4px;
  }

  .items-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
    max-height: 300px;
    overflow-y: auto;
  }

  .array-item {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 8px;
    background: #f9f9f9;
    border: 1px solid #e0e0e0;
    border-radius: 6px;
    transition: all 0.2s;
  }

  .array-item:hover {
    background: #f5f5f5;
    border-color: #ccc;
  }

  .item-controls {
    display: flex;
    gap: 2px;
  }

  .item-value {
    flex: 1;
    font-family: 'Monaco', 'Menlo', 'Courier New', monospace;
    font-size: 13px;
    color: #333;
    padding: 4px 8px;
    cursor: pointer;
    border-radius: 4px;
    transition: background 0.2s;
    background: transparent;
    border: none;
    text-align: left;
    width: 100%;
  }

  .item-value:hover {
    background: #eee;
  }

  .item-edit-input {
    flex: 1;
    padding: 4px 8px;
    font-family: 'Monaco', 'Menlo', 'Courier New', monospace;
    font-size: 13px;
    border: 1px solid #1976d2;
    border-radius: 4px;
    outline: none;
  }

  .control-btn {
    padding: 4px 8px;
    border: 1px solid #ddd;
    border-radius: 4px;
    background: white;
    cursor: pointer;
    font-size: 12px;
    transition: all 0.2s;
    display: flex;
    align-items: center;
    justify-content: center;
    min-width: 28px;
  }

  .control-btn:hover:not(:disabled) {
    background: #f0f0f0;
    border-color: #ccc;
  }

  .control-btn:disabled {
    opacity: 0.3;
    cursor: not-allowed;
  }

  .move-btn {
    font-weight: bold;
  }

  .delete-btn:hover:not(:disabled) {
    background: #ffebee;
    border-color: #f44336;
  }

  .save-btn {
    color: #4caf50;
    font-weight: bold;
  }

  .save-btn:hover:not(:disabled) {
    background: #e8f5e9;
    border-color: #4caf50;
  }

  .cancel-btn {
    color: #f44336;
    font-weight: bold;
  }

  .cancel-btn:hover:not(:disabled) {
    background: #ffebee;
    border-color: #f44336;
  }

  .add-item-section {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  .add-input {
    flex: 1;
    padding: 8px 12px;
    font-size: 14px;
    font-family: 'Monaco', 'Menlo', 'Courier New', monospace;
    border: 1px solid #ccc;
    border-radius: 6px;
    background: white;
    transition: all 0.2s ease;
  }

  .add-input:focus {
    outline: none;
    border-color: #ff9800;
    box-shadow: 0 0 0 3px rgba(255, 152, 0, 0.1);
  }

  .add-btn {
    padding: 8px 16px;
    background: #ff9800;
    color: white;
    border: none;
    border-radius: 6px;
    cursor: pointer;
    font-weight: 500;
    transition: all 0.2s;
  }

  .add-btn:hover:not(:disabled) {
    background: #f57c00;
  }

  .add-btn:disabled {
    background: #ccc;
    cursor: not-allowed;
  }

  .hint {
    font-size: 11px;
    color: #999;
  }

  /* Dark mode */
  @media (prefers-color-scheme: dark) {
    .array-option {
      background: #2a2a2a;
      border-color: #404040;
    }

    .array-option:hover {
      border-color: #555;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
    }

    .label {
      color: #e0e0e0;
    }

    .path,
    .description {
      color: #999;
    }

    .error-message {
      background: #4a1e1e;
      color: #f44336;
    }

    .array-item {
      background: #1e1e1e;
      border-color: #555;
    }

    .array-item:hover {
      background: #252525;
      border-color: #666;
    }

    .item-value {
      color: #e0e0e0;
    }

    .item-value:hover {
      background: #333;
    }

    .item-edit-input {
      background: #1a1a1a;
      border-color: #64b5f6;
      color: #e0e0e0;
    }

    .control-btn {
      background: #333;
      border-color: #555;
      color: #e0e0e0;
    }

    .control-btn:hover:not(:disabled) {
      background: #404040;
      border-color: #666;
    }

    .delete-btn:hover:not(:disabled) {
      background: #4a1e1e;
      border-color: #f44336;
    }

    .save-btn:hover:not(:disabled) {
      background: #1e4a2e;
      border-color: #4caf50;
    }

    .cancel-btn:hover:not(:disabled) {
      background: #4a1e1e;
      border-color: #f44336;
    }

    .add-input {
      background: #1a1a1a;
      border-color: #555;
      color: #e0e0e0;
    }

    .add-input:focus {
      border-color: #ffb74d;
      box-shadow: 0 0 0 3px rgba(255, 183, 77, 0.2);
    }

    .hint {
      color: #777;
    }
  }
</style>
