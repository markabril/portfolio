<script setup lang="ts">
import { computed } from 'vue'
import { renderMarkdown } from '~/utils/markdown'

const props = defineProps<{ source: string }>()
const html = computed(() => renderMarkdown(props.source))
</script>

<template>
  <!-- eslint-disable-next-line vue/no-v-html -- input is author-controlled and raw HTML is stripped by renderMarkdown (see app/utils/markdown.ts) -->
  <div class="prose" v-html="html" />
</template>

<style scoped>
.prose { color: var(--text-muted); }
.prose :deep(h2) { color: var(--text); font-size: 1.35rem; margin: var(--space-8) 0 var(--space-3); }
.prose :deep(h3) { color: var(--text); font-size: 1.1rem; margin: var(--space-6) 0 var(--space-2); }
.prose :deep(p) { margin: 0 0 var(--space-4); }
.prose :deep(ul) { padding-left: 1.2rem; margin: 0 0 var(--space-4); }
.prose :deep(li) { margin-bottom: var(--space-2); }
.prose :deep(a) { color: var(--accent-alt); }
.prose :deep(code) {
  font-family: var(--font-mono);
  font-size: 0.85em;
  background: var(--surface);
  padding: 0.1rem 0.35rem;
  border-radius: 4px;
}
</style>
