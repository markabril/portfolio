<script setup lang="ts">
import type { Project } from '~~/schema/portfolio'

withDefaults(defineProps<{ size?: Project['size'] }>(), { size: 'standard' })
</script>

<template>
  <div class="tile" :class="`tile--${size}`">
    <slot />
  </div>
</template>

<style scoped>
.tile {
  background: var(--surface);
  border: 1px solid var(--surface-border);
  border-radius: var(--radius-lg);
  backdrop-filter: blur(12px);
  padding: var(--space-6);
  min-height: 180px;
}
.tile--wide { grid-column: span 2; }
.tile--tall { grid-row: span 2; }
.tile--standard { grid-column: span 1; }

@media (max-width: 720px) {
  .tile--wide, .tile--tall { grid-column: span 1; grid-row: span 1; }
}
</style>
