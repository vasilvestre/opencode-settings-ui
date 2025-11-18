<script lang="ts">
  interface Props {
    label: string;
    checked: boolean;
    disabled?: boolean;
    onToggle: () => void;
  }

  let { label, checked = $bindable(), disabled = false, onToggle }: Props = $props();

  function handleClick() {
    if (!disabled) {
      onToggle();
    }
  }
</script>

<button
  type="button"
  class="toggle-row"
  class:disabled
  onclick={handleClick}
  {disabled}
>
  <span class="label">{label}</span>
  <div class="toggle-switch" class:checked>
    <div class="toggle-thumb"></div>
  </div>
</button>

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

  .label {
    font-size: 14px;
    font-weight: 500;
    color: #333;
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
</style>
