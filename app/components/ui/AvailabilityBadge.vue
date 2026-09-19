<script setup lang="ts">
import type { Profile } from '~~/schema/portfolio'

defineProps<{ availability: Profile['availability'] }>()
</script>

<template>
  <span class="badge" :data-status="availability.status">
    <span class="dot" aria-hidden="true" />
    {{ availability.label }}
  </span>
</template>

<style scoped>
.badge {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  font-size: 0.75rem;
  border-radius: 999px;
  padding: 0.25rem 0.7rem;
  border: 1px solid;
}
.dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }

.badge[data-status='open'] {
  color: #6ee7b7;
  background: rgba(16, 185, 129, 0.12);
  border-color: rgba(16, 185, 129, 0.3);
}
.badge[data-status='limited'] {
  color: #fcd34d;
  background: rgba(245, 158, 11, 0.12);
  border-color: rgba(245, 158, 11, 0.3);
}
.badge[data-status='closed'] {
  color: var(--text-muted);
  background: var(--surface);
  border-color: var(--surface-border);
}
</style>
