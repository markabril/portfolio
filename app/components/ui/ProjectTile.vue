<script setup lang="ts">
import type { Project } from '~~/schema/portfolio'

defineProps<{ project: Project }>()
</script>

<template>
  <NuxtLink class="project" :href="`/projects/${project.slug}`">
    <!-- Intrinsic size reserves the box before the image loads (no layout shift);
         CSS `aspect-ratio: 16 / 9` + `width: 100%` still governs the rendered size. -->
    <img
      class="cover"
      :src="project.cover.src"
      :alt="project.cover.alt"
      width="800"
      height="450"
      loading="lazy"
      decoding="async"
    />
    <div class="meta">
      <h3 class="title">{{ project.title }}</h3>
      <p class="summary">{{ project.summary }}</p>
      <div class="tags">
        <TagChip v-for="tag in project.tags" :key="tag" :label="tag" />
      </div>
    </div>
  </NuxtLink>
</template>

<style scoped>
.project {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  height: 100%;
  text-decoration: none;
  transition: transform 0.25s ease;
}
.project:hover { transform: translateY(-4px); }

.cover {
  width: 100%;
  aspect-ratio: 16 / 9;
  object-fit: cover;
  border-radius: var(--radius);
  background: linear-gradient(120deg, var(--accent), var(--accent-alt));
}

.title { font-size: 1.05rem; font-weight: 600; }
.summary { font-size: 0.85rem; color: var(--text-muted); margin: 0; }
.tags { display: flex; flex-wrap: wrap; gap: var(--space-2); margin-top: auto; }
</style>
