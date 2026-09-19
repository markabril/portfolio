<script setup lang="ts">
import type { AboutConfig } from '~~/schema/portfolio'
import { ref } from 'vue'

defineProps<{ about: AboutConfig }>()

const root = ref<HTMLElement | null>(null)
useReveal(root)
</script>

<template>
  <section id="about" ref="root" class="section">
    <div class="container">
      <p class="section-label">{{ about.heading }}</p>
      <div class="grid">
        <GlassCard data-reveal class="bio">
          <MarkdownBody :source="about.body" />
        </GlassCard>
        <div class="stats">
          <GlassCard
            v-for="highlight in about.highlights"
            :key="highlight.label"
            data-reveal
            class="highlight"
          >
            <span class="value">
              {{ highlight.value }}<span v-if="highlight.unit" class="unit">{{ highlight.unit }}</span>
            </span>
            <span class="label">{{ highlight.label }}</span>
          </GlassCard>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.grid { display: grid; grid-template-columns: 1.7fr 1fr; gap: var(--space-4); align-items: start; }
.stats { display: grid; gap: var(--space-4); }

.highlight { display: flex; flex-direction: column; gap: var(--space-1); }
.value { font-size: 2rem; font-weight: 800; letter-spacing: -0.03em; }
.unit { font-size: 0.9rem; margin-left: 0.15rem; color: var(--text-muted); }
.label { font-size: 0.8rem; color: var(--text-muted); }

@media (max-width: 720px) {
  .grid { grid-template-columns: 1fr; }
}
</style>
