<script setup lang="ts">
const props = defineProps<{ index: number; count: number; title: string }>()
defineEmits<{ remove: []; up: []; down: [] }>()

const name = () => props.title || `item ${props.index + 1}`
</script>

<template>
  <fieldset class="list-row">
    <legend>{{ title || `Item ${index + 1}` }}</legend>
    <div class="row-actions">
      <button type="button" class="move-up" :disabled="index === 0" :aria-label="`Move ${name()} up`" @click="$emit('up')">↑</button>
      <button type="button" class="move-down" :disabled="index === count - 1" :aria-label="`Move ${name()} down`" @click="$emit('down')">↓</button>
      <button type="button" class="remove-item" :aria-label="`Remove ${name()}`" @click="$emit('remove')">Remove</button>
    </div>
    <slot />
  </fieldset>
</template>

<style scoped>
.list-row { border: 1px solid var(--surface-border); border-radius: var(--radius-md); padding: var(--space-4); margin: 0 0 var(--space-4); min-width: 0; }
legend { font-size: 0.8rem; color: var(--text-muted); padding: 0 var(--space-2); }
.row-actions { display: flex; gap: var(--space-2); justify-content: flex-end; margin-bottom: var(--space-3); }
.row-actions button { font: inherit; font-size: 0.75rem; background: none; border: 1px solid var(--surface-border); border-radius: var(--radius-sm); color: var(--text-muted); padding: 0.2rem 0.6rem; cursor: pointer; }
.row-actions button:disabled { opacity: 0.4; cursor: default; }
.row-actions button:focus-visible { outline: 2px solid var(--accent-alt); outline-offset: 2px; }
</style>
