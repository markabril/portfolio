<script setup lang="ts">
defineProps<{ label: string }>()
</script>

<template>
  <span class="chip">{{ label }}</span>
</template>

<style scoped>
.chip {
  display: inline-block;
  font-family: var(--font-mono);
  font-size: 0.7rem;
  color: var(--text-muted);
  border: 1px solid var(--surface-border);
  border-radius: 999px;
  padding: 0.15rem 0.6rem;
}
</style>
