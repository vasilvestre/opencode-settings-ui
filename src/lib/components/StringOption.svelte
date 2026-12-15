<script lang="ts">
  import type { ConfigOption } from '$lib/types';
  import { updateOption, validateOptionValue } from '$lib/config-api';
  import FieldHelp from '$lib/components/FieldHelp.svelte';
  
  let { 
    option, 
    scope = 'global' 
  }: { 
    option: ConfigOption;
    scope?: 'global' | 'project' | 'custom';
  } = $props();

  // Local state
  let inputValue = $state(option.value as string);
  let validationError = $state('');
  let isValidating = $state(false);
  let isDirty = $state(false);
  let justSaved = $state(false);

  // Check if this is an enum-constrained string
  const hasEnumValues = $derived(
    option.validation.enumValues && option.validation.enumValues.length > 0
  );

  // Handle input change
  function handleInput(event: Event) {
    const target = event.target as HTMLInputElement | HTMLSelectElement;
    inputValue = target.value;
    isDirty = true;
    justSaved = false;
    validationError = ''; // Clear errors on input
  }

  // Validate on blur
  async function handleBlur() {
    if (!isDirty) return;

    isValidating = true;
    validationError = '';

    try {
      const result = await validateOptionValue(option.path, inputValue);
      
      if (!result.isValid && result.errors.length > 0) {
        validationError = result.errors[0].message;
      } else {
        // Value is valid, save it
        await updateOption(scope, option.path, inputValue);
        isDirty = false;
        justSaved = true;
        // Clear saved indicator after 2 seconds
        setTimeout(() => {
          justSaved = false;
        }, 2000);
      }
    } catch (error) {
      validationError = error instanceof Error ? error.message : 'Validation failed';
    } finally {
      isValidating = false;
    }
  }

  // Handle enter key to trigger blur
  function handleKeydown(event: KeyboardEvent) {
    if (event.key === 'Enter') {
      (event.target as HTMLInputElement).blur();
    }
  }
</script>

<div class="string-option">
  <div class="label-section">
    <label for={option.path} class="label">{option.label}</label>
    <span class="path">{option.path}</span>
    <FieldHelp path={option.path} description={option.description} type={option.valueType} />
  </div>
  
  <div class="input-section">
    {#if hasEnumValues}
      <!-- Enum dropdown -->
      <select
        id={option.path}
        value={inputValue}
        oninput={handleInput}
        onblur={handleBlur}
        class:error={!!validationError}
        disabled={isValidating}
      >
        {#each option.validation.enumValues || [] as enumValue}
          <option value={enumValue}>{enumValue}</option>
        {/each}
      </select>
    {:else}
      <!-- Text input -->
      <input
        id={option.path}
        type="text"
        value={inputValue}
        oninput={handleInput}
        onblur={handleBlur}
        onkeydown={handleKeydown}
        class:error={!!validationError}
        disabled={isValidating}
        placeholder={option.validation.pattern ? `Pattern: ${option.validation.pattern}` : ''}
      />
    {/if}
    
    {#if isValidating}
      <span class="validation-spinner">⏳</span>
    {:else if justSaved}
      <span class="saved-indicator" title="Saved successfully">✓</span>
    {:else if isDirty && !validationError}
      <span class="unsaved-indicator" title="Unsaved changes">•</span>
    {/if}
  </div>
  
  {#if validationError}
    <div class="validation-error">
      {validationError}
    </div>
  {/if}
  
  {#if option.validation.minLength || option.validation.maxLength}
    <div class="hint">
      {#if option.validation.minLength && option.validation.maxLength}
        Length: {option.validation.minLength}-{option.validation.maxLength} characters
      {:else if option.validation.minLength}
        Minimum length: {option.validation.minLength} characters
      {:else if option.validation.maxLength}
        Maximum length: {option.validation.maxLength} characters
      {/if}
    </div>
  {/if}
</div>

<style>
  .string-option {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 14px 16px;
    background: white;
    border: 1px solid #e0e0e0;
    border-radius: 8px;
    transition: all 0.2s ease;
  }

  .string-option:hover {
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

  .input-section {
    display: flex;
    align-items: center;
    gap: 8px;
    position: relative;
  }

  input,
  select {
    flex: 1;
    padding: 8px 12px;
    font-size: 14px;
    font-family: 'Monaco', 'Menlo', 'Courier New', monospace;
    border: 1px solid #ccc;
    border-radius: 6px;
    background: white;
    transition: all 0.2s ease;
  }

  input:focus,
  select:focus {
    outline: none;
    border-color: #1976d2;
    box-shadow: 0 0 0 3px rgba(25, 118, 210, 0.1);
  }

  input.error,
  select.error {
    border-color: #d32f2f;
  }

  input.error:focus,
  select.error:focus {
    box-shadow: 0 0 0 3px rgba(211, 47, 47, 0.1);
  }

  input:disabled,
  select:disabled {
    background: #f5f5f5;
    cursor: not-allowed;
  }

  .validation-spinner {
    font-size: 14px;
    animation: pulse 1s ease-in-out infinite;
  }

  @keyframes pulse {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.5; }
  }

  .unsaved-indicator {
    color: #ff9800;
    font-size: 20px;
    line-height: 1;
  }

  .saved-indicator {
    color: #4caf50;
    font-size: 18px;
    font-weight: bold;
    line-height: 1;
    animation: fadeIn 0.3s ease-in;
  }

  @keyframes fadeIn {
    from { opacity: 0; transform: scale(0.8); }
    to { opacity: 1; transform: scale(1); }
  }

  .validation-error {
    font-size: 12px;
    color: #d32f2f;
    padding: 4px 8px;
    background: #ffebee;
    border-radius: 4px;
  }

  .hint {
    font-size: 11px;
    color: #999;
  }

  /* Dark mode styles */
  @media (prefers-color-scheme: dark) {
    .string-option {
      background: #2a2a2a;
      border-color: #404040;
    }

    .string-option:hover {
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

    input,
    select {
      background: #1a1a1a;
      border-color: #555;
      color: #e0e0e0;
    }

    input:focus,
    select:focus {
      border-color: #64b5f6;
      box-shadow: 0 0 0 3px rgba(100, 181, 246, 0.2);
    }

    input.error,
    select.error {
      border-color: #f44336;
    }

    input.error:focus,
    select.error:focus {
      box-shadow: 0 0 0 3px rgba(244, 67, 54, 0.2);
    }

    input:disabled,
    select:disabled {
      background: #333;
    }

    .validation-error {
      background: #4a1e1e;
      color: #f44336;
    }

    .hint {
      color: #777;
    }
  }
</style>
