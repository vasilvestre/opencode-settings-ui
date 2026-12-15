<script lang="ts">
  import type { ConfigOption } from '$lib/types';
  import FieldHelp from '$lib/components/FieldHelp.svelte';

  let { option }: { option: ConfigOption } = $props();

  function formatValue(opt: ConfigOption): string {
    switch (opt.valueType) {
      case 'string':
        return opt.value as string;
      case 'number':
        return String(opt.value);
      case 'array':
        return JSON.stringify(opt.value, null, 2);
      case 'object':
        return JSON.stringify(opt.value, null, 2);
      case 'null':
        return 'null';
      default:
        return String(opt.value);
    }
  }

  function getTypeLabel(type: string): string {
    return type.toLowerCase();
  }

  const isMultiline = $derived(option.valueType === 'array' || option.valueType === 'object');
</script>

<div class="option-container">
  <div class="label-section">
    <span class="label">{option.label}</span>
    <span class="path">{option.path}</span>
    <FieldHelp path={option.path} description={option.description} type={option.valueType} />
    <span class="type-badge" class:string={option.valueType === 'string'} class:number={option.valueType === 'number'} class:array={option.valueType === 'array'} class:object={option.valueType === 'object'}>
      {getTypeLabel(option.valueType)}
    </span>
  </div>
  <div class="value-section">
    {#if isMultiline}
      <pre class="value-display multiline">{formatValue(option)}</pre>
    {:else}
      <div class="value-display">{formatValue(option)}</div>
    {/if}
  </div>
</div>

<style>
  .option-container {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    padding: 14px 16px;
    background: white;
    border: 1px solid #e0e0e0;
    border-radius: 8px;
    transition: all 0.2s ease;
    gap: 16px;
    min-width: 0;
  }

  .option-container:hover {
    border-color: #bdbdbd;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.05);
  }

  .label-section {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .label {
    font-size: 15px;
    font-weight: 500;
    color: #1a1a1a;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .path {
    font-size: 12px;
    font-family: 'Monaco', 'Menlo', 'Courier New', monospace;
    color: #666;
    overflow-wrap: break-word;
    word-break: break-all;
  }

  .type-badge {
    display: inline-block;
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    padding: 2px 8px;
    border-radius: 4px;
    background: #e0e0e0;
    color: #666;
    width: fit-content;
  }

  .type-badge.string {
    background: #e3f2fd;
    color: #1976d2;
  }

  .type-badge.number {
    background: #f3e5f5;
    color: #7b1fa2;
  }

  .type-badge.array {
    background: #fff3e0;
    color: #f57c00;
  }

  .type-badge.object {
    background: #e8f5e9;
    color: #388e3c;
  }

  .value-section {
    flex-shrink: 0;
    max-width: 50%;
    min-width: 0;
    overflow: hidden;
  }

  .value-display {
    font-size: 14px;
    color: #424242;
    padding: 8px 12px;
    background: #f5f5f5;
    border-radius: 6px;
    border: 1px solid #e0e0e0;
    font-family: 'Monaco', 'Menlo', 'Courier New', monospace;
    overflow-wrap: break-word;
    word-break: break-word;
  }

  .value-display.multiline {
    white-space: pre-wrap;
    word-break: break-word;
    max-height: 200px;
    overflow-y: auto;
    font-size: 12px;
    line-height: 1.5;
  }

  /* Dark mode styles */
  @media (prefers-color-scheme: dark) {
    .option-container {
      background: #2a2a2a;
      border-color: #404040;
    }

    .option-container:hover {
      border-color: #555;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
    }

    .label {
      color: #e0e0e0;
    }

    .path {
      color: #999;
    }

    .type-badge {
      background: #404040;
      color: #aaa;
    }

    .type-badge.string {
      background: #1e3a5f;
      color: #64b5f6;
    }

    .type-badge.number {
      background: #4a1e4a;
      color: #ba68c8;
    }

    .type-badge.array {
      background: #4a3a1e;
      color: #ffb74d;
    }

    .type-badge.object {
      background: #1e4a2e;
      color: #81c784;
    }

    .value-display {
      background: #1a1a1a;
      border-color: #404040;
      color: #e0e0e0;
    }
  }
</style>
