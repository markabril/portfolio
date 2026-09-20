<script setup lang="ts">
import type { Project } from '~~/schema/portfolio'
import { computed, ref } from 'vue'

const props = defineProps<{ projects: Project[] }>()

const featured = computed(() => props.projects.filter((p) => p.featured))
const hasMore = computed(() => props.projects.some((p) => !p.featured))

const root = ref<HTMLElement | null>(null)
useReveal(root)
</script>

<template>
  <section id="work" ref="root" class="section">
    <div class="container">
      <p class="section-label">Selected work</p>
      <div class="bento">
        <BentoTile
          v-for="project in featured"
          :key="project.slug"
          :size="project.size"
          data-reveal
        >
          <ProjectTile :project="project" />
        </BentoTile>

        <BentoTile v-if="hasMore" size="standard" data-reveal>
          <NuxtLink class="all-work" to="/projects">All work →</NuxtLink>
        </BentoTile>
      </div>
    </div>
  </section>
</template>

<style scoped>
.bento {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  grid-auto-rows: minmax(180px, auto);
  gap: var(--space-4);
}

.all-work {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  text-decoration: none;
  color: var(--text-muted);
  font-size: 0.9rem;
}
.all-work:hover { color: var(--text); }

@media (max-width: 1000px) { .bento { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 720px) { .bento { grid-template-columns: 1fr; } }
</style>
