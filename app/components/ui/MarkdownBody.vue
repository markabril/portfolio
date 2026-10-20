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
  background: var(--surface-hover);
  padding: 0.1rem 0.35rem;
  border-radius: 4px;
}

/*
 * GFM is enabled, so case-study prose can legitimately produce ordered lists,
 * blockquotes, fenced code, tables, images and rules. Styling only the inline
 * element set leaves fenced code inheriting the inline-code pill (broken for
 * multi-line), tables overflowing the card, and images unconstrained.
 */
.prose :deep(ol) { padding-left: 1.2rem; margin: 0 0 var(--space-4); }

.prose :deep(blockquote) {
  margin: 0 0 var(--space-4);
  padding-left: var(--space-4);
  border-left: 2px solid var(--accent);
  color: var(--text-muted);
}

.prose :deep(pre) {
  background: rgba(0, 0, 0, 0.3);
  border: 1px solid var(--surface-border);
  border-radius: var(--radius);
  padding: var(--space-4);
  overflow-x: auto;
  margin: 0 0 var(--space-4);
}
/* Undo the inline pill for fenced blocks. */
.prose :deep(pre code) {
  background: none;
  padding: 0;
  border-radius: 0;
  font-size: 0.85rem;
  line-height: 1.6;
}

.prose :deep(table) {
  width: 100%;
  border-collapse: collapse;
  margin: 0 0 var(--space-4);
  font-size: 0.9rem;
  display: block;
  overflow-x: auto;
}
.prose :deep(th),
.prose :deep(td) {
  border: 1px solid var(--surface-border);
  padding: var(--space-2) var(--space-3);
  text-align: left;
}
.prose :deep(th) { color: var(--text); font-weight: 600; }

.prose :deep(img) {
  max-width: 100%;
  height: auto;
  border-radius: var(--radius);
  margin: 0 0 var(--space-4);
}

.prose :deep(hr) {
  border: 0;
  border-top: 1px solid var(--surface-border);
  margin: var(--space-8) 0;
}

.prose :deep(strong) { color: var(--text); }
</style>
