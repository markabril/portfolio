<script setup lang="ts">
defineProps<{
  label: string
  id: string
  modelValue: string
  type?: 'text' | 'url' | 'email' | 'color' | 'textarea'
  hint?: string
  rows?: number
}>()

defineEmits<{ 'update:modelValue': [string] }>()
</script>

<template>
  <div class="field">
    <label :for="id">{{ label }}</label>
    <textarea
      v-if="type === 'textarea'"
      :id="id"
      :rows="rows ?? 6"
      :value="modelValue"
      :aria-describedby="hint ? `${id}-hint` : undefined"
      @input="$emit('update:modelValue', ($event.target as HTMLTextAreaElement).value)"
    />
    <input
      v-else
      :id="id"
      :type="type ?? 'text'"
      :value="modelValue"
      :aria-describedby="hint ? `${id}-hint` : undefined"
      @input="$emit('update:modelValue', ($event.target as HTMLInputElement).value)"
    />
    <p v-if="hint" :id="`${id}-hint`" class="hint">{{ hint }}</p>
  </div>
</template>

<style scoped>
.field { display: grid; gap: var(--space-1); margin-bottom: var(--space-4); }
label { font-size: 0.8rem; color: var(--text-muted); }
input, textarea {
  font: inherit;
  padding: 0.55rem 0.75rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--surface-border);
  background: var(--bg);
  color: var(--text);
}
input[type='color'] { padding: 0.2rem; height: 2.4rem; }
textarea { font-family: var(--font-mono); font-size: 0.85rem; line-height: 1.5; resize: vertical; }
input:focus-visible, textarea:focus-visible { outline: 2px solid var(--accent-alt); outline-offset: 2px; }
.hint { font-size: 0.75rem; color: var(--text-faint); margin: 0; }
</style>
