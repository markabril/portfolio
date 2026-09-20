<script setup lang="ts">
import type { SkillGroup } from '~~/schema/portfolio'
import { ref } from 'vue'

defineProps<{ groups: SkillGroup[] }>()

const root = ref<HTMLElement | null>(null)
useReveal(root)
</script>

<template>
  <section id="stack" ref="root" class="section">
    <div class="container">
      <p class="section-label">Stack</p>
      <div class="groups">
        <GlassCard v-for="group in groups" :key="group.name" data-reveal class="group">
          <h3 class="name">{{ group.name }}</h3>
          <ul class="items">
            <li v-for="item in group.items" :key="item.name" :data-level="item.level">
              <span class="dot" aria-hidden="true" />
              <span>{{ item.name }}</span>
            </li>
          </ul>
        </GlassCard>
      </div>
    </div>
  </section>
</template>

<style scoped>
.groups { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: var(--space-4); }
.name { font-size: 0.95rem; margin-bottom: var(--space-4); }
.items { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-2); }
.items li { display: flex; align-items: center; gap: var(--space-2); font-size: 0.85rem; color: var(--text-muted); }

.dot { width: 6px; height: 6px; border-radius: 50%; flex: none; }
[data-level='core'] .dot { background: var(--accent); }
[data-level='working'] .dot { background: var(--accent-alt); opacity: 0.8; }
[data-level='familiar'] .dot { background: var(--text-faint); }
</style>
