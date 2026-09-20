<script setup lang="ts">
import type { Profile } from '~~/schema/portfolio'
import { computed, onMounted, onUnmounted, ref } from 'vue'

const props = defineProps<{
  profile: Profile
  sections: { id: string; label: string }[]
}>()

const active = useScrollSpy(props.sections.map((s) => s.id))
const scrolled = ref(false)

const onScroll = () => { scrolled.value = window.scrollY > 120 }
onMounted(() => { onScroll(); window.addEventListener('scroll', onScroll, { passive: true }) })
onUnmounted(() => window.removeEventListener('scroll', onScroll))

const initials = computed(() => props.profile.initials)
</script>

<template>
  <a class="skip-link" href="#main">Skip to content</a>
  <header class="header" :class="{ 'header--solid': scrolled }">
    <div class="bar">
      <a href="#top" class="mark" :aria-label="`${profile.name} — back to top`">{{ initials }}</a>
      <nav aria-label="Sections">
        <a
          v-for="section in sections"
          :key="section.id"
          :href="`#${section.id}`"
          :class="{ 'is-active': active === section.id }"
          :aria-current="active === section.id ? 'true' : undefined"
        >{{ section.label }}</a>
      </nav>
    </div>
  </header>
</template>

<style scoped>
.header {
  position: sticky;
  top: 0;
  z-index: 50;
  padding: var(--space-4) var(--space-6);
}

.bar {
  max-width: var(--maxw);
  margin: 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  padding: var(--space-3) var(--space-4);
  border-radius: 999px;
  border: 1px solid transparent;
  transition: background-color 0.3s ease, border-color 0.3s ease;
}

.header--solid .bar {
  background: var(--surface);
  border-color: var(--surface-border);
  backdrop-filter: blur(12px);
}

.mark { font-weight: 700; text-decoration: none; letter-spacing: -0.02em; }

nav { display: flex; gap: var(--space-4); }

nav a {
  font-size: 0.85rem;
  color: var(--text-muted);
  text-decoration: none;
  transition: color 0.2s ease;
}
nav a:hover, nav a.is-active { color: var(--text); }

@media (max-width: 560px) {
  nav { gap: var(--space-3); }
  nav a { font-size: 0.75rem; }
}
</style>
