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
  let inputValue = $state(String(option.value));
  let validationError = $state('');
  let isValidating = $state(false);
  let isDirty = $state(false);

  // Check for NaN immediately on input
  let isInvalidNumber = $state(false);

  // Handle input change with immediate NaN validation
  function handleInput(event: Event) {
    const target = event.target as HTMLInputElement;
    inputValue = target.value;
    isDirty = true;
    validationError = ''; // Clear validation errors on input
    
    // Immediate NaN check
    const numValue = parseFloat(inputValue);
    isInvalidNumber = inputValue.trim() !== '' && isNaN(numValue);
  }

  // Validate on blur with range constraints
  async function handleBlur() {
    if (!isDirty) return;

    // First check for NaN
    const numValue = parseFloat(inputValue);
    if (isNaN(numValue)) {
      validationError = 'Must be a valid number';
      return;
    }

    isValidating = true;
    validationError = '';

    try {
      const result = await validateOptionValue(option.path, numValue);
      
      if (!result.isValid && result.errors.length > 0) {
        validationError = result.errors[0].message;
      } else {
        // Value is valid, save it as a number
        await updateOption(scope, option.path, numValue);
        isDirty = false;
        isInvalidNumber = false;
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

  // Check if constraints are present
  const hasMinValue = $derived(option.validation.minValue !== undefined);
  const hasMaxValue = $derived(option.validation.maxValue !== undefined);
  const hasRange = $derived(hasMinValue || hasMaxValue);
</script>

<div class="number-option">
  <div class="label-section">
    <label for={option.path} class="label">{option.label}</label>
    <span class="path">{option.path}</span>
    <FieldHelp path={option.path} description={option.description} type={option.valueType} />
  </div>
  
  <div class="input-section">
    <input
      id={option.path}
      type="number"
      value={inputValue}
      oninput={handleInput}
      onblur={handleBlur}
      onkeydown={handleKeydown}
      class:error={!!validationError || isInvalidNumber}
      disabled={isValidating}
      step="any"
      min={option.validation.minValue}
      max={option.validation.maxValue}
    />
    
    {#if isValidating}
      <span class="validation-spinner">⏳</span>
    {/if}
    
    {#if isDirty && !validationError && !isInvalidNumber}
      <span class="unsaved-indicator">•</span>
    {/if}
  </div>
  
  {#if validationError}
    <div class="validation-error">
      {validationError}
    </div>
  {:else if isInvalidNumber}
    <div class="validation-error">
      Must be a valid number
    </div>
  {/if}
  
  {#if hasRange}
    <div class="hint">
      {#if hasMinValue && hasMaxValue}
        Range: {option.validation.minValue} - {option.validation.maxValue}
      {:else if hasMinValue}
        Minimum: {option.validation.minValue}
      {:else if hasMaxValue}
        Maximum: {option.validation.maxValue}
      {/if}
    </div>
  {/if}
</div>

<style>
  .number-option {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 14px 16px;
    background: white;
    border: 1px solid #e0e0e0;
    border-radius: 8px;
    transition: all 0.2s ease;
  }

  .number-option:hover {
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

  input {
    flex: 1;
    padding: 8px 12px;
    font-size: 14px;
    font-family: 'Monaco', 'Menlo', 'Courier New', monospace;
    border: 1px solid #ccc;
    border-radius: 6px;
    background: white;
    transition: all 0.2s ease;
  }

  input:focus {
    outline: none;
    border-color: #7b1fa2;
    box-shadow: 0 0 0 3px rgba(123, 31, 162, 0.1);
  }

  input.error {
    border-color: #d32f2f;
  }

  input.error:focus {
    box-shadow: 0 0 0 3px rgba(211, 47, 47, 0.1);
  }

  input:disabled {
    background: #f5f5f5;
    cursor: not-allowed;
  }

  /* Remove spinner arrows in Chrome, Safari, Edge, Opera */
  input::-webkit-outer-spin-button,
  input::-webkit-inner-spin-button {
    -webkit-appearance: none;
    margin: 0;
  }

  /* Remove spinner arrows in Firefox */
  input[type=number] {
    -moz-appearance: textfield;
    appearance: textfield;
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
    .number-option {
      background: #2a2a2a;
      border-color: #404040;
    }

    .number-option:hover {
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

    input {
      background: #1a1a1a;
      border-color: #555;
      color: #e0e0e0;
    }

    input:focus {
      border-color: #ba68c8;
      box-shadow: 0 0 0 3px rgba(186, 104, 200, 0.2);
    }

    input.error {
      border-color: #f44336;
    }

    input.error:focus {
      box-shadow: 0 0 0 3px rgba(244, 67, 54, 0.2);
    }

    input:disabled {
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
