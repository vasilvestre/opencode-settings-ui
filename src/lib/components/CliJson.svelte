<script lang="ts">
  interface Props {
    value: unknown;
    onChange: (value: unknown) => void;
  }

  let { value, onChange }: Props = $props();
  let raw = $state(JSON.stringify(value ?? null, null, 2));
  let error = $state('');

  function handleInput(event: Event) {
    raw = (event.currentTarget as HTMLTextAreaElement).value;
    try {
      const parsed = JSON.parse(raw);
      error = '';
      onChange(parsed);
    } catch {
      error = 'Invalid JSON';
    }
  }
</script>

<textarea class="cli-json" rows="4" value={raw} oninput={handleInput} spellcheck="false"></textarea>
{#if error}
  <span class="json-error">{error}</span>
{/if}

<style>
  .cli-json {
    width: 100%;
    font-family: monospace;
    font-size: 0.85rem;
    padding: 0.35rem;
    border: 1px solid #ced4da;
    border-radius: 4px;
    background: #fff;
    color: #212529;
  }

  .json-error {
    color: #dc3545;
    font-size: 0.78rem;
  }
</style>
