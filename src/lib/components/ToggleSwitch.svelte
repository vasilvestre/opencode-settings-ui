<script lang="ts">
  import FieldHelp from '$lib/components/FieldHelp.svelte';
  interface Props {
    label: string;
    path: string;
    checked: boolean;
    disabled?: boolean;
    onToggle: () => void | Promise<void>;
    description?: string;
  }

  let { label, path, checked, disabled = false, onToggle, description = '' }: Props = $props();

  async function handleClick() {
    if (!disabled) {
      await onToggle();
    }
  }
</script>

<div class="toggle-wrapper">
<button
  type="button"
  class="toggle-row"
  class:disabled
  onclick={handleClick}
  {disabled}
>
  <div class="label-section">
    <span class="label">{label}</span>
    <span class="path">{path}</span>
  </div>
  <div class="toggle-switch" class:checked>
    <div class="toggle-thumb"></div>
  </div>
</button>
<FieldHelp path={path} description={description} />
</div>

<style>
  .toggle-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 12px 16px;
    background: transparent;
    border: 1px solid #e0e0e0;
    border-radius: 8px;
    cursor: pointer;
    transition: all 0.2s ease;
    width: 100%;
    text-align: left;
  }

  .toggle-row:hover:not(.disabled) {
    background: #f5f5f5;
    border-color: #d0d0d0;
  }

  .toggle-row.disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .label-section {
    display: flex;
    flex-direction: column;
    gap: 4px;
    flex: 1;
  }

  .label {
    font-size: 16px;
    font-weight: 600;
    color: #1a1a1a;
  }

  .path {
    font-size: 12px;
    font-family: 'Monaco', 'Menlo', 'Ubuntu Mono', monospace;
    color: #666;
  }

  .toggle-switch {
    position: relative;
    width: 44px;
    height: 24px;
    background: #ccc;
    border-radius: 12px;
    transition: background 0.3s ease;
  }

  .toggle-switch.checked {
    background: #4caf50;
  }

  .toggle-thumb {
    position: absolute;
    top: 2px;
    left: 2px;
    width: 20px;
    height: 20px;
    background: white;
    border-radius: 50%;
    transition: transform 0.3s ease;
    box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2);
  }

  .toggle-switch.checked .toggle-thumb {
    transform: translateX(20px);
  }

  @media (prefers-color-scheme: dark) {
    .toggle-row {
      border-color: #444;
    }

    .toggle-row:hover:not(.disabled) {
      background: #333;
      border-color: #555;
    }

    .label {
      color: #e0e0e0;
    }

    .path {
      color: #999;
    }

    .toggle-switch {
      background: #555;
    }
  }
</style>
