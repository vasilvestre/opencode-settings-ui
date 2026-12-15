<script lang="ts">
  import { updateOption } from '$lib/config-api';
  import type { FieldSchema } from '$lib/crud-schemas';
  import FieldHelp from '$lib/components/FieldHelp.svelte';

  /**
   * Generic CRUD Editor Component
   * 
   * Supports any parent-type configuration node with dynamic field schemas.
   * Use this for Agent, Provider, Permission, LSP, Command, etc.
   * 
   * @example
   * <GenericCrudEditor
   *   configKey="agent"
   *   scope="global"
   *   items={agentConfig}
   *   itemLabel="Agent"
   *   itemLabelPlural="Agents"
   *   idField="name"
   *   schema={agentFieldSchema}
   * />
   */

  let { 
    configKey,
    scope = 'global',
    items = {},
    itemLabel = 'Item',
    itemLabelPlural = 'Items',
    idField = 'id',
    schema = [],
    icon = '⚙️',
    emptyMessage = undefined,
    addButtonText = undefined,
    enabledField = undefined,
    infoNote = undefined
  }: { 
    configKey: string;
    scope?: 'global' | 'project' | 'custom';
    items?: Record<string, unknown>;
    itemLabel?: string;
    itemLabelPlural?: string;
    idField?: string;
    schema?: FieldSchema[];
    icon?: string;
    emptyMessage?: string;
    addButtonText?: string;
    enabledField?: string; // Field name that controls enabled/disabled state (e.g., 'enabled', 'disabled', 'disable')
    infoNote?: {
      title: string;
      content: string; // Can contain HTML
      type?: 'info' | 'warning';
      links?: Array<{ text: string; url: string }>;
    };
  } = $props();

  // Local state
  let itemList = $state<Record<string, Record<string, unknown>>>(normalizeItems(items));
  let isAdding = $state(false);
  let editingItem = $state<string | null>(null);
  let error = $state('');
  let deleteConfirm = $state<string | null>(null);
  let showInfoNote = $state(true);

  // Form state - dynamic based on schema
  let formData = $state<Record<string, unknown>>({});
  let formId = $state('');

  // Load info note preference from localStorage
  $effect(() => {
    if (infoNote && typeof localStorage !== 'undefined') {
      const storageKey = `hideInfoNote_${configKey}`;
      const hidden = localStorage.getItem(storageKey);
      if (hidden === 'true') {
        showInfoNote = false;
      }
    }
  });

  function closeInfoNote() {
    showInfoNote = false;
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(`hideInfoNote_${configKey}`, 'true');
    }
  }

  function showInfoNoteBox() {
    showInfoNote = true;
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(`hideInfoNote_${configKey}`);
    }
  }

  // Normalize items from config
  function normalizeItems(rawItems: Record<string, unknown>): Record<string, Record<string, unknown>> {
    const normalized: Record<string, Record<string, unknown>> = {};
    
    for (const [key, value] of Object.entries(rawItems)) {
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        normalized[key] = value as Record<string, unknown>;
      }
    }
    
    return normalized;
  }

  // Sort object keys with priority fields first, then alphabetically
  function sortItemFields(item: Record<string, unknown>): [string, unknown][] {
    const priorityFields = ['enabled', 'disabled', 'disable', 'command', 'model', 'name', 'description'];
    const entries = Object.entries(item);
    
    // Separate priority and other fields
    const priority: [string, unknown][] = [];
    const others: [string, unknown][] = [];
    
    for (const entry of entries) {
      if (priorityFields.includes(entry[0])) {
        priority.push(entry);
      } else {
        others.push(entry);
      }
    }
    
    // Sort priority fields by their order in priorityFields array
    priority.sort(([a], [b]) => {
      const aIdx = priorityFields.indexOf(a);
      const bIdx = priorityFields.indexOf(b);
      return aIdx - bIdx;
    });
    
    // Sort other fields alphabetically
    others.sort(([a], [b]) => a.localeCompare(b));
    
    return [...priority, ...others];
  }

  // Sort items alphabetically by ID
  const itemEntries = $derived(
    Object.entries(itemList).sort(([a], [b]) => a.localeCompare(b))
  );

  // Check if a field should be visible based on conditional logic
  function isFieldVisible(field: FieldSchema): boolean {
    if (configKey === 'mcp.servers') {
      const serverType = (formData['type'] as string) || 'local';
      if (['command', 'cwd', 'environment'].includes(field.key)) {
        return serverType === 'local';
      }
      if (['url', 'headers', 'oauth', 'identity'].includes(field.key)) {
        return serverType === 'remote';
      }
    }
    return true;
  }

  // Initialize form data with default values from schema
  function initFormData() {
    const data: Record<string, unknown> = {};
    for (const field of schema) {
      if (field.defaultValue !== undefined) {
        data[field.key] = field.defaultValue;
      } else if (field.type === 'boolean') {
        data[field.key] = false;
      } else if (field.type === 'array' || field.type === 'stringArray') {
        data[field.key] = [];
      } else if (field.type === 'object' || field.type === 'keyValuePairs') {
        data[field.key] = {};
      } else if (field.type === 'number') {
        data[field.key] = field.min ?? 0;
      } else {
        data[field.key] = '';
      }
    }
    return data;
  }

  // Reset form
  function resetForm() {
    formId = '';
    formData = initFormData();
    error = '';
  }

  // Start adding
  function startAdd() {
    resetForm();
    isAdding = true;
    editingItem = null;
  }

  // Start editing
  function startEdit(id: string) {
    const item = itemList[id];
    if (!item) return;

    formId = id;
    formData = JSON.parse(JSON.stringify(item)); // Deep clone
    error = '';
    
    editingItem = id;
    isAdding = false;
  }

  // Cancel editing
  function cancelEdit() {
    isAdding = false;
    editingItem = null;
    resetForm();
  }

  // Save item
  async function saveItem() {
    if (!formId.trim()) {
      error = `${itemLabel} ${idField} is required`;
      return;
    }

    // Validate required fields
    for (const field of schema) {
      if (field.required && !formData[field.key]) {
        error = `${field.label} is required`;
        return;
      }
    }

    try {
      // Check if ID already exists (for new items)
      if (isAdding && itemList[formId]) {
        error = `${itemLabel} "${formId}" already exists`;
        return;
      }

      // Clean up temporary form fields (those starting with _new_)
      const cleanedData = Object.fromEntries(
        Object.entries(formData).filter(([key]) => !key.startsWith('_new_'))
      );

      // If editing and ID changed, delete old entry
      if (editingItem && editingItem !== formId) {
        const updatedItems = { ...itemList };
        delete updatedItems[editingItem];
        updatedItems[formId] = cleanedData;
        itemList = updatedItems;
      } else {
        itemList = { ...itemList, [formId]: cleanedData };
      }

      // Save to config
      await updateOption(scope, configKey, itemList);

      cancelEdit();
    } catch (e) {
      error = e instanceof Error ? e.message : 'Failed to save';
    }
  }

  // Delete item
  async function deleteItem(id: string) {
    if (deleteConfirm !== id) {
      deleteConfirm = id;
      setTimeout(() => { deleteConfirm = null; }, 3000);
      return;
    }

    try {
      const updatedItems = { ...itemList };
      delete updatedItems[id];
      itemList = updatedItems;

      await updateOption(scope, configKey, updatedItems);
      deleteConfirm = null;
    } catch (e) {
      error = e instanceof Error ? e.message : 'Failed to delete';
    }
  }

  // Toggle enabled/disabled state
  async function toggleEnabled(id: string) {
    if (!enabledField) return;
    
    const item = itemList[id];
    if (!item) return;

    try {
      const currentValue = item[enabledField];
      let newValue: boolean;
      
      // Handle different field name conventions
      // 'enabled' field: true = enabled, false = disabled
      // 'disabled' or 'disable' fields: false = enabled, true = disabled
      if (enabledField === 'enabled') {
        newValue = !currentValue;
      } else {
        newValue = !currentValue;
      }
      
      const updatedItem = { ...item, [enabledField]: newValue };
      itemList = { ...itemList, [id]: updatedItem };
      
      await updateOption(scope, configKey, itemList);
    } catch (e) {
      error = e instanceof Error ? e.message : 'Failed to toggle status';
    }
  }

  // Check if item is enabled
  function isItemEnabled(item: Record<string, unknown>): boolean {
    if (!enabledField) return true;
    
    const value = item[enabledField];
    
    // Handle different field name conventions
    if (enabledField === 'enabled') {
      return value === true;
    } else if (enabledField === 'disabled' || enabledField === 'disable') {
      return value !== true;
    }
    
    return true;
  }

  // Render field based on type
  function getFieldValue(key: string): unknown {
    return formData[key];
  }

  function setFieldValue(key: string, value: unknown) {
    formData = { ...formData, [key]: value };
  }
</script>

<div class="crud-editor">
  <div class="header">
    <h2>{icon} {itemLabelPlural}</h2>
    {#if !isAdding && !editingItem}
      <button class="btn-primary" onclick={startAdd}>
        + {addButtonText || `Add ${itemLabel}`}
      </button>
    {/if}
  </div>

  {#if error}
    <div class="error-banner">{error}</div>
  {/if}

  <!-- Info Note Box -->
  {#if infoNote}
    {#if showInfoNote}
      <div class="info-note" class:info-note-warning={infoNote.type === 'warning'}>
        <button class="info-note-close" onclick={closeInfoNote} title="Close">×</button>
        <h3>{infoNote.title}</h3>
        <div class="info-note-content">
          {@html infoNote.content}
        </div>
        {#if infoNote.links && infoNote.links.length > 0}
          <div class="info-note-links">
            {#each infoNote.links as link}
              <a href={link.url} target="_blank" rel="noopener noreferrer">{link.text} →</a>
            {/each}
          </div>
        {/if}
      </div>
    {:else}
      <div class="show-note-container">
        <button class="show-note-btn" onclick={showInfoNoteBox} title="Show information">
          💡 Show tips
        </button>
      </div>
    {/if}
  {/if}

  <!-- Add/Edit Form -->
  {#if isAdding || editingItem}
    <div class="form-container">
      <h3>{isAdding ? 'Add' : 'Edit'} {itemLabel}</h3>
      
      <!-- ID Field -->
      <div class="form-group">
        <label for="item-id">{itemLabel} {idField}</label>
        <input
          id="item-id"
          type="text"
          bind:value={formId}
          placeholder={`e.g., my-${itemLabel.toLowerCase()}`}
          disabled={!!editingItem}
          class="input"
        />
      </div>

      <!-- Dynamic Fields from Schema -->
      {#each schema as field}
        {#if isFieldVisible(field)}
          <div class="form-group">
            <label for={`field-${field.key}`}>
              {field.label}
              {#if field.required}<span class="required">*</span>{/if}
            </label>
            <FieldHelp path={`${configKey}.${formId || '*'}.${field.key}`} description={field.description ?? ''} />

          {#if field.type === 'string'}
            <input
              id={`field-${field.key}`}
              type="text"
              bind:value={formData[field.key]}
              placeholder={field.placeholder}
              class="input"
            />
          {:else if field.type === 'number'}
            <input
              id={`field-${field.key}`}
              type="number"
              bind:value={formData[field.key]}
              min={field.min}
              max={field.max}
              step="any"
              class="input"
            />
          {:else if field.type === 'boolean'}
            <label class="checkbox-container">
              <input
                id={`field-${field.key}`}
                type="checkbox"
                checked={formData[field.key] as boolean}
                onchange={(e) => {
                  formData[field.key] = (e.target as HTMLInputElement).checked;
                }}
              />
              <span class="checkbox-label">Enable</span>
            </label>
          {:else if field.type === 'enum' && field.enumValues}
            <select
              id={`field-${field.key}`}
              bind:value={formData[field.key]}
              class="input"
            >
              {#each field.enumValues as enumVal}
                <option value={enumVal}>{enumVal}</option>
              {/each}
            </select>
          {:else if field.type === 'stringArray'}
            <div class="array-editor">
              <div class="array-items">
                {#each (formData[field.key] as string[] || []) as item, idx}
                  <div class="array-item">
                    <input
                      type="text"
                      value={item}
                      oninput={(e) => {
                        const arr = [...(formData[field.key] as string[])];
                        arr[idx] = (e.target as HTMLInputElement).value;
                        formData[field.key] = arr;
                      }}
                      class="input"
                      placeholder="Array item"
                    />
                    <button 
                      type="button"
                      class="btn-icon btn-remove"
                      onclick={() => {
                        const arr = [...(formData[field.key] as string[])];
                        arr.splice(idx, 1);
                        formData[field.key] = arr;
                      }}
                    >
                      ✕
                    </button>
                  </div>
                {/each}
              </div>
              <button 
                type="button"
                class="btn-secondary btn-add"
                onclick={() => {
                  const arr = [...(formData[field.key] as string[] || [])];
                  arr.push('');
                  formData[field.key] = arr;
                }}
              >
                + Add Item
              </button>
            </div>
          {:else if field.type === 'array'}
            <textarea
              id={`field-${field.key}`}
              bind:value={formData[field.key]}
              placeholder="JSON array: [...]"
              class="input textarea"
              rows="4"
            ></textarea>
          {:else if field.type === 'object' || field.type === 'keyValuePairs'}
            <div class="keyvalue-editor">
              <div class="keyvalue-items">
                {#each Object.entries(formData[field.key] as Record<string, unknown> || {}) as [k, v], idx}
                  <div class="keyvalue-item">
                    <input
                      type="text"
                      value={k}
                      class="input key-input"
                      placeholder="key"
                      readonly
                    />
                    <input
                      type="text"
                      value={typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v)}
                      oninput={(e) => {
                        const obj = { ...(formData[field.key] as Record<string, unknown>) };
                        const inputValue = (e.target as HTMLInputElement).value;
                        // Try to parse as JSON if it looks like JSON, otherwise store as string
                        try {
                          if (inputValue.trim().startsWith('{') || inputValue.trim().startsWith('[')) {
                            obj[k] = JSON.parse(inputValue);
                          } else {
                            obj[k] = inputValue;
                          }
                        } catch {
                          obj[k] = inputValue;
                        }
                        formData[field.key] = obj;
                      }}
                      class="input value-input"
                      placeholder="value"
                    />
                    <button 
                      type="button"
                      class="btn-icon btn-remove"
                      onclick={() => {
                        const obj = { ...(formData[field.key] as Record<string, unknown>) };
                        delete obj[k];
                        formData[field.key] = obj;
                      }}
                    >
                      ✕
                    </button>
                  </div>
                {/each}
              </div>
              <div class="keyvalue-add">
                <input
                  type="text"
                  value={String(formData[`_new_${field.key}_key`] || '')}
                  oninput={(e) => {
                    formData[`_new_${field.key}_key`] = (e.target as HTMLInputElement).value;
                  }}
                  class="input"
                  placeholder="New key"
                />
                <input
                  type="text"
                  value={String(formData[`_new_${field.key}_value`] || '')}
                  oninput={(e) => {
                    formData[`_new_${field.key}_value`] = (e.target as HTMLInputElement).value;
                  }}
                  class="input"
                  placeholder="New value"
                />
                <button 
                  type="button"
                  class="btn-secondary"
                  onclick={() => {
                    const newKey = formData[`_new_${field.key}_key`] as string;
                    const rawValue = formData[`_new_${field.key}_value`];
                    if (newKey) {
                      const obj = { ...(formData[field.key] as Record<string, unknown> || {}) };
                      let newValue: unknown = rawValue;
                      if (typeof rawValue === 'string') {
                        const trimmed = rawValue.trim();
                        try {
                          if (trimmed.startsWith('{') || trimmed.startsWith('[')) newValue = JSON.parse(trimmed);
                        } catch {
                          newValue = rawValue;
                        }
                      }
                      obj[newKey] = newValue;
                      formData[field.key] = obj;
                      formData[`_new_${field.key}_key`] = '';
                      formData[`_new_${field.key}_value`] = '';
                    }
                  }}
                >
                  + Add
                </button>
              </div>
            </div>
          {:else if field.type === 'nestedObject' && field.nestedSchema}
            <div class="nested-object-editor">
              <div class="nested-items">
                {#each Object.entries(formData[field.key] as Record<string, Record<string, unknown>> || {}) as [nestedKey, nestedValue], idx}
                  <div class="nested-item">
                    <div class="nested-item-header">
                      <h4 class="nested-item-title">{nestedKey}</h4>
                      <button 
                        type="button"
                        class="btn-icon btn-remove"
                        onclick={() => {
                          const obj = { ...(formData[field.key] as Record<string, unknown>) };
                          delete obj[nestedKey];
                          formData[field.key] = obj;
                        }}
                      >
                        ✕ Remove
                      </button>
                    </div>
                    <div class="nested-item-fields">
                      {#each field.nestedSchema as nestedField}
                        <div class="form-group nested-field">
                          <label for={`nested-${field.key}-${nestedKey}-${nestedField.key}`}>
                            {nestedField.label}
                            {#if nestedField.required}<span class="required">*</span>{/if}
                          </label>
                          {#if nestedField.description}
                            <p class="field-description">{nestedField.description}</p>
                          {/if}

                          {#if nestedField.type === 'string'}
                            <input
                              id={`nested-${field.key}-${nestedKey}-${nestedField.key}`}
                              type="text"
                              value={String(nestedValue[nestedField.key] ?? '')}
                              oninput={(e) => {
                                const parentObj = { ...(formData[field.key] as Record<string, Record<string, unknown>>) };
                                parentObj[nestedKey] = { ...parentObj[nestedKey], [nestedField.key]: (e.target as HTMLInputElement).value };
                                formData[field.key] = parentObj;
                              }}
                              placeholder={nestedField.placeholder}
                              class="input"
                            />
                          {:else if nestedField.type === 'boolean'}
                            <label class="checkbox-container">
                              <input
                                id={`nested-${field.key}-${nestedKey}-${nestedField.key}`}
                                type="checkbox"
                                checked={nestedValue[nestedField.key] as boolean ?? false}
                                onchange={(e) => {
                                  const parentObj = { ...(formData[field.key] as Record<string, Record<string, unknown>>) };
                                  parentObj[nestedKey] = { ...parentObj[nestedKey], [nestedField.key]: (e.target as HTMLInputElement).checked };
                                  formData[field.key] = parentObj;
                                }}
                              />
                              <span class="checkbox-label">Enable</span>
                            </label>
                          {:else if nestedField.type === 'keyValuePairs'}
                            <div class="keyvalue-editor nested-kv">
                              <div class="keyvalue-items">
                                {#each Object.entries(nestedValue[nestedField.key] as Record<string, unknown> || {}) as [k, v]}
                                  <div class="keyvalue-item">
                                    <input type="text" value={k} class="input key-input" placeholder="key" readonly />
                                    <input
                                      type="text"
                                      value={typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v)}
                                      oninput={(e) => {
                                        const parentObj = { ...(formData[field.key] as Record<string, Record<string, unknown>>) };
                                        const kvObj = { ...(parentObj[nestedKey][nestedField.key] as Record<string, unknown> || {}) };
                                        const inputValue = (e.target as HTMLInputElement).value;
                                        try {
                                          if (inputValue.trim().startsWith('{') || inputValue.trim().startsWith('[')) {
                                            kvObj[k] = JSON.parse(inputValue);
                                          } else {
                                            kvObj[k] = inputValue;
                                          }
                                        } catch {
                                          kvObj[k] = inputValue;
                                        }
                                        parentObj[nestedKey] = { ...parentObj[nestedKey], [nestedField.key]: kvObj };
                                        formData[field.key] = parentObj;
                                      }}
                                      class="input value-input"
                                      placeholder="value"
                                    />
                                    <button 
                                      type="button"
                                      class="btn-icon btn-remove"
                                      onclick={() => {
                                        const parentObj = { ...(formData[field.key] as Record<string, Record<string, unknown>>) };
                                        const kvObj = { ...(parentObj[nestedKey][nestedField.key] as Record<string, unknown>) };
                                        delete kvObj[k];
                                        parentObj[nestedKey] = { ...parentObj[nestedKey], [nestedField.key]: kvObj };
                                        formData[field.key] = parentObj;
                                      }}
                                    >
                                      ✕
                                    </button>
                                  </div>
                                {/each}
                              </div>
                              <div class="keyvalue-add">
                                <input
                                  type="text"
                                  value={String(formData[`_new_${field.key}_${nestedKey}_${nestedField.key}_key`] || '')}
                                  oninput={(e) => {
                                    formData[`_new_${field.key}_${nestedKey}_${nestedField.key}_key`] = (e.target as HTMLInputElement).value;
                                  }}
                                  class="input"
                                  placeholder="New key"
                                />
                                <input
                                  type="text"
                                  value={String(formData[`_new_${field.key}_${nestedKey}_${nestedField.key}_value`] || '')}
                                  oninput={(e) => {
                                    formData[`_new_${field.key}_${nestedKey}_${nestedField.key}_value`] = (e.target as HTMLInputElement).value;
                                  }}
                                  class="input"
                                  placeholder="New value"
                                />
                                <button 
                                  type="button"
                                  class="btn-secondary btn-sm"
                                  onclick={() => {
                                    const newKey = formData[`_new_${field.key}_${nestedKey}_${nestedField.key}_key`] as string;
                                    const newValue = formData[`_new_${field.key}_${nestedKey}_${nestedField.key}_value`];
                                    if (newKey) {
                                      const parentObj = { ...(formData[field.key] as Record<string, Record<string, unknown>>) };
                                      const kvObj = { ...(parentObj[nestedKey][nestedField.key] as Record<string, unknown> || {}) };
                                      kvObj[newKey] = newValue;
                                      parentObj[nestedKey] = { ...parentObj[nestedKey], [nestedField.key]: kvObj };
                                      formData[field.key] = parentObj;
                                      formData[`_new_${field.key}_${nestedKey}_${nestedField.key}_key`] = '';
                                      formData[`_new_${field.key}_${nestedKey}_${nestedField.key}_value`] = '';
                                    }
                                  }}
                                >
                                  + Add
                                </button>
                              </div>
                            </div>
                          {/if}
                        </div>
                      {/each}
                    </div>
                  </div>
                {/each}
              </div>
              <div class="nested-add-section">
                <h4>Add New {field.label}</h4>
                <input
                  type="text"
                  value={String(formData[`_new_${field.key}_key`] || '')}
                  oninput={(e) => {
                    formData[`_new_${field.key}_key`] = (e.target as HTMLInputElement).value;
                  }}
                  class="input"
                  placeholder="Model name (e.g., gpt-4)"
                />
                <button 
                  type="button"
                  class="btn-secondary"
                  onclick={() => {
                    const newKey = formData[`_new_${field.key}_key`] as string;
                    if (newKey) {
                      const obj = { ...(formData[field.key] as Record<string, unknown> || {}) };
                      // Initialize with default values from nestedSchema
                      const newObj: Record<string, unknown> = {};
                      for (const nf of field.nestedSchema || []) {
                        if (nf.defaultValue !== undefined) {
                          newObj[nf.key] = nf.defaultValue;
                        } else if (nf.type === 'boolean') {
                          newObj[nf.key] = false;
                        } else if (nf.type === 'keyValuePairs') {
                          newObj[nf.key] = {};
                        }
                      }
                      obj[newKey] = newObj;
                      formData[field.key] = obj;
                      formData[`_new_${field.key}_key`] = '';
                    }
                  }}
                >
                  + Add {field.label}
                </button>
              </div>
            </div>
          {/if}
          </div>
        {/if}
      {/each}

      <div class="form-actions">
        <button class="btn-primary" onclick={saveItem}>
          {isAdding ? 'Add' : 'Save'} {itemLabel}
        </button>
        <button class="btn-secondary" onclick={cancelEdit}>Cancel</button>
      </div>
    </div>
  {/if}

  <!-- Items List -->
  {#if !isAdding && !editingItem}
    {#if itemEntries.length === 0}
      <div class="empty-state">
        <p>{emptyMessage || `No ${itemLabelPlural.toLowerCase()} configured yet.`}</p>
        <p class="empty-hint">Click "+ {addButtonText || `Add ${itemLabel}`}" to create your first {itemLabel.toLowerCase()}.</p>
      </div>
    {:else}
      <div class="items-list">
        {#each itemEntries as [id, item]}
          <div class="item-card" class:item-disabled={!isItemEnabled(item)}>
            <div class="item-header">
              <div class="item-title">
                <h4>{id}</h4>
                {#if enabledField}
                  <span class="status-badge" class:status-enabled={isItemEnabled(item)} class:status-disabled={!isItemEnabled(item)}>
                    {isItemEnabled(item) ? '✓ Enabled' : '✗ Disabled'}
                  </span>
                {/if}
              </div>
              <div class="item-actions">
                {#if enabledField}
                  <button 
                    class="btn-icon btn-toggle" 
                    onclick={() => toggleEnabled(id)}
                    title={isItemEnabled(item) ? 'Disable' : 'Enable'}
                  >
                    {isItemEnabled(item) ? '⏸️' : '▶️'}
                  </button>
                {/if}
                <button class="btn-icon" onclick={() => startEdit(id)} title="Edit">✏️</button>
                <button 
                  class="btn-icon btn-delete" 
                  onclick={() => deleteItem(id)}
                  title={deleteConfirm === id ? 'Click again to confirm' : 'Delete'}
                >
                  {deleteConfirm === id ? '⚠️ Confirm?' : '🗑️'}
                </button>
              </div>
            </div>
            <div class="item-details">
              {#each sortItemFields(item).slice(0, 3) as [key, value]}
                <div class="detail-row">
                  <span class="detail-key">{key}:</span>
                  <span class="detail-value">
                    {#if typeof value === 'boolean'}
                      {value ? '✓' : '✗'}
                    {:else if Array.isArray(value)}
                      {#if value.length === 0}
                        []
                      {:else if value.length <= 3}
                        [{value.map(v => typeof v === 'object' && v !== null ? JSON.stringify(v).slice(0, 30) : String(v).slice(0, 20)).join(', ')}]
                      {:else}
                        [{value.slice(0, 2).map(v => typeof v === 'object' && v !== null ? JSON.stringify(v).slice(0, 30) : String(v).slice(0, 20)).join(', ')}, +{value.length - 2} more]
                      {/if}
                    {:else if typeof value === 'object' && value !== null}
                      {#if Object.keys(value).length === 0}
                        {'{}'}
                      {:else if Object.keys(value).length === 1}
                        {Object.keys(value)[0]}: {JSON.stringify(Object.values(value)[0]).slice(0, 40)}...
                      {:else if Object.keys(value).length <= 3}
                        {Object.keys(value).join(', ')}
                      {:else}
                        {Object.keys(value).slice(0, 3).join(', ')}, +{Object.keys(value).length - 3} more
                      {/if}
                    {:else}
                      {String(value).slice(0, 50)}{String(value).length > 50 ? '...' : ''}
                    {/if}
                  </span>
                </div>
              {/each}
            </div>
          </div>
        {/each}
      </div>
    {/if}
  {/if}
</div>

<style>
  .crud-editor {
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

  .form-container {
    background: #f8f9fa;
    border: 1px solid #dee2e6;
    border-radius: 8px;
    padding: 1.5rem;
  }

  .form-container h3 {
    margin-top: 0;
    margin-bottom: 1.5rem;
  }

  .form-group {
    margin-bottom: 1.25rem;
  }

  .form-group label {
    display: block;
    font-weight: 600;
    margin-bottom: 0.5rem;
    color: #495057;
  }

  .required {
    color: #dc3545;
    margin-left: 0.25rem;
  }

  .field-description {
    margin: 0.25rem 0 0.5rem 0;
    font-size: 0.875rem;
    color: #6c757d;
  }

  .input {
    width: 100%;
    padding: 0.5rem 0.75rem;
    border: 1px solid #ced4da;
    border-radius: 4px;
    font-family: inherit;
    font-size: 0.95rem;
  }

  .input:focus {
    outline: none;
    border-color: #80bdff;
    box-shadow: 0 0 0 0.2rem rgba(0, 123, 255, 0.25);
  }

  .input:disabled {
    background-color: #e9ecef;
    cursor: not-allowed;
  }

  .form-actions {
    display: flex;
    gap: 0.75rem;
    margin-top: 1.5rem;
  }

  .btn-primary, .btn-secondary, .btn-icon {
    padding: 0.5rem 1rem;
    border: none;
    border-radius: 4px;
    cursor: pointer;
    font-size: 0.95rem;
    font-weight: 500;
    transition: all 0.15s;
  }

  .btn-primary {
    background: #007bff;
    color: white;
  }

  .btn-primary:hover {
    background: #0056b3;
  }

  .btn-secondary {
    background: #6c757d;
    color: white;
  }

  .btn-secondary:hover {
    background: #545b62;
  }

  .btn-icon {
    padding: 0.35rem 0.5rem;
    background: transparent;
    border: 1px solid #dee2e6;
    font-size: 1rem;
  }

  .btn-icon:hover {
    background: #e9ecef;
  }

  .btn-delete:hover {
    background: #fff5f5;
    border-color: #fcc;
  }

  .empty-state {
    text-align: center;
    padding: 3rem 1rem;
    color: #6c757d;
  }

  .empty-state p {
    margin: 0.5rem 0;
  }

  .empty-hint {
    font-size: 0.9rem;
    color: #adb5bd;
  }

  .items-list {
    display: grid;
    gap: 1rem;
  }

  .item-card {
    background: white;
    border: 1px solid #dee2e6;
    border-radius: 6px;
    padding: 1rem;
    transition: box-shadow 0.15s;
  }

  .item-card:hover {
    box-shadow: 0 2px 8px rgba(0,0,0,0.1);
  }

  .item-card.item-disabled {
    opacity: 0.6;
    background: #f8f9fa;
  }

  .item-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 0.75rem;
  }

  .item-title {
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }

  .item-header h4 {
    margin: 0;
    font-size: 1.1rem;
    color: #212529;
  }

  .status-badge {
    padding: 0.25rem 0.5rem;
    border-radius: 12px;
    font-size: 0.75rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.5px;
  }

  .status-enabled {
    background: #d4edda;
    color: #155724;
    border: 1px solid #c3e6cb;
  }

  .status-disabled {
    background: #f8d7da;
    color: #721c24;
    border: 1px solid #f5c6cb;
  }

  .item-actions {
    display: flex;
    gap: 0.5rem;
  }

  .btn-toggle {
    background: #e3f2fd;
    border: 1px solid #90caf9;
  }

  .btn-toggle:hover {
    background: #bbdefb;
  }

  .item-details {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .detail-row {
    display: flex;
    gap: 0.5rem;
    font-size: 0.9rem;
  }

  .detail-key {
    font-weight: 500;
    color: #6c757d;
    min-width: 100px;
  }

  .detail-value {
    color: #212529;
    font-family: 'Courier New', monospace;
    word-break: break-all;
  }

  .checkbox-container {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    cursor: pointer;
  }

  .checkbox-container input[type="checkbox"] {
    width: 1.25rem;
    height: 1.25rem;
    cursor: pointer;
  }

  .checkbox-label {
    font-weight: normal;
    cursor: pointer;
  }

  .textarea {
    resize: vertical;
    font-family: 'Courier New', monospace;
    font-size: 0.9rem;
  }

  .array-editor, .keyvalue-editor {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  .array-items, .keyvalue-items {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .array-item, .keyvalue-item {
    display: flex;
    gap: 0.5rem;
    align-items: center;
  }

  .array-item input, .keyvalue-item input {
    flex: 1;
  }

  .key-input {
    flex: 0 0 30%;
  }

  .value-input {
    flex: 1;
  }

  .btn-remove {
    flex: 0 0 auto;
    background: #f8d7da;
    color: #721c24;
    border-color: #f5c6cb;
    padding: 0.35rem 0.6rem;
  }

  .btn-remove:hover {
    background: #f5c6cb;
  }

  .btn-add {
    align-self: flex-start;
  }

  .keyvalue-add {
    display: flex;
    gap: 0.5rem;
    align-items: center;
  }

  .keyvalue-add input {
    flex: 1;
  }

  .keyvalue-add button {
    flex: 0 0 auto;
  }

  /* Info note styles */
  .info-note {
    position: relative;
    padding: 1.5rem;
    background: #e3f2fd;
    border: 1px solid #90caf9;
    border-radius: 8px;
    margin-bottom: 1.5rem;
  }

  .info-note-warning {
    background: #fff3e0;
    border-color: #ffb74d;
  }

  .info-note-close {
    position: absolute;
    top: 0.75rem;
    right: 0.75rem;
    background: none;
    border: none;
    font-size: 1.5rem;
    cursor: pointer;
    color: #1976d2;
    padding: 0;
    width: 30px;
    height: 30px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 4px;
    transition: background-color 0.2s;
  }

  .info-note-close:hover {
    background: rgba(25, 118, 210, 0.1);
  }

  .info-note-warning .info-note-close {
    color: #e65100;
  }

  .info-note-warning .info-note-close:hover {
    background: rgba(230, 81, 0, 0.1);
  }

  .info-note h3 {
    margin: 0 0 0.75rem 0;
    font-size: 1.1rem;
    color: #1976d2;
    padding-right: 2rem;
  }

  .info-note-warning h3 {
    color: #e65100;
  }

  .info-note-content {
    color: #555;
    line-height: 1.6;
  }

  .info-note-content :global(p) {
    margin: 0.5rem 0;
  }

  .info-note-content :global(ul) {
    margin: 0.75rem 0;
    padding-left: 1.5rem;
  }

  .info-note-content :global(li) {
    margin: 0.25rem 0;
  }

  .info-note-content :global(code) {
    background: #bbdefb;
    padding: 0.15rem 0.4rem;
    border-radius: 3px;
    font-family: 'Monaco', 'Menlo', monospace;
    font-size: 0.9em;
    color: #0d47a1;
  }

  .info-note-warning .info-note-content :global(code) {
    background: #ffe0b2;
    color: #e65100;
  }

  .info-note-content :global(strong) {
    font-weight: 600;
  }

  .info-note-links {
    margin-top: 0.75rem;
    display: flex;
    gap: 1rem;
    flex-wrap: wrap;
  }

  .info-note-links a {
    color: #1976d2;
    text-decoration: none;
    font-weight: 500;
  }

  .info-note-links a:hover {
    text-decoration: underline;
  }

  .info-note-warning .info-note-links a {
    color: #e65100;
  }

  .show-note-container {
    display: flex;
    justify-content: flex-end;
    margin-bottom: 1rem;
  }

  .show-note-btn {
    padding: 0.5rem 1rem;
    background: #e3f2fd;
    color: #1976d2;
    border: 1px solid #90caf9;
    border-radius: 6px;
    cursor: pointer;
    font-size: 0.9rem;
    font-weight: 500;
    transition: all 0.2s;
    display: flex;
    align-items: center;
    gap: 0.25rem;
  }

  .show-note-btn:hover {
    background: #bbdefb;
    border-color: #64b5f6;
  }

  /* Nested object editor styles */
  .nested-object-editor {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    padding: 1rem;
    background: #f8f9fa;
    border: 1px solid #dee2e6;
    border-radius: 6px;
  }

  .nested-items {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .nested-item {
    background: white;
    border: 1px solid #dee2e6;
    border-radius: 6px;
    padding: 1rem;
  }

  .nested-item-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 1rem;
    padding-bottom: 0.75rem;
    border-bottom: 2px solid #e9ecef;
  }

  .nested-item-title {
    margin: 0;
    font-size: 1rem;
    font-weight: 600;
    color: #495057;
  }

  .nested-item-fields {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .nested-field {
    margin-bottom: 0;
  }

  .nested-add-section {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    padding: 1rem;
    background: white;
    border: 2px dashed #dee2e6;
    border-radius: 6px;
  }

  .nested-add-section h4 {
    margin: 0;
    font-size: 0.95rem;
    color: #6c757d;
  }

  .nested-kv {
    background: #f8f9fa;
    padding: 0.75rem;
    border-radius: 4px;
  }

  .btn-sm {
    padding: 0.35rem 0.75rem;
    font-size: 0.875rem;
  }
</style>
