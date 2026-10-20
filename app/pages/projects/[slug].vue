<script setup lang="ts">
const route = useRoute()
const portfolio = await usePortfolio()

const project = computed(() =>
  portfolio.value.projects.find((p) => p.slug === route.params.slug),
)

if (!project.value) {
  throw createError({ statusCode: 404, statusMessage: 'Project not found', fatal: true })
}

useHead({ htmlAttrs: { lang: () => portfolio.value.meta.locale } })

// The 404 guard above runs once; if an admin edit later removes this project the
// getters below must not throw, hence the optional chaining.
useSeoMeta({
  title: () => `${project.value?.title ?? 'Project'} — ${portfolio.value.profile.name}`,
  description: () => project.value?.summary,
  ogTitle: () => project.value?.title,
  ogDescription: () => project.value?.summary,
  // Social crawlers ignore relative og:image paths.
  ogImage: () =>
    project.value ? new URL(project.value.cover.src, portfolio.value.meta.url).href : undefined,
  ogUrl: () => new URL(route.path, portfolio.value.meta.url).href,
  ogType: 'article',
  twitterCard: 'summary_large_image',
})
</script>

<template>
  <div v-if="project">
    <a href="#main" class="skip-link">Skip to content</a>
    <AuroraBackdrop :theme="portfolio.theme" />

    <header class="topbar">
      <div class="container">
        <NuxtLink to="/#work" class="back">← Back to work</NuxtLink>
      </div>
    </header>

    <main id="main" tabindex="-1" class="container">
      <p class="meta">{{ project.year }} · {{ project.role }}</p>
      <h1 class="title">{{ project.title }}</h1>
      <p class="summary">{{ project.summary }}</p>

      <div class="tags">
        <TagChip v-for="tag in project.tags" :key="tag" :label="tag" />
      </div>

      <div class="links">
        <a v-if="project.links.live" :href="project.links.live" target="_blank" rel="noopener noreferrer">
          Live site ↗<span class="visually-hidden"> (opens in a new tab)</span>
        </a>
        <a v-if="project.links.repo" :href="project.links.repo" target="_blank" rel="noopener noreferrer">
          Repository ↗<span class="visually-hidden"> (opens in a new tab)</span>
        </a>
      </div>

      <!-- Intrinsic size reserves the box before the image loads (no layout shift). -->
      <img
        class="cover"
        :src="project.cover.src"
        :alt="project.cover.alt"
        width="1600"
        height="900"
        decoding="async"
      />

      <article class="body">
        <MarkdownBody :source="project.body" />
      </article>
    </main>

    <TheFooter :profile="portfolio.profile" />
  </div>
</template>

<style scoped>
.topbar { padding: var(--space-6) 0; }
.back { font-size: 0.85rem; color: var(--text-muted); text-decoration: none; }
.back:hover { color: var(--text); }

.meta { font-family: var(--font-mono); font-size: 0.8rem; color: var(--text-faint); margin: 0; }
.title { font-size: clamp(2rem, 6vw, 3.5rem); font-weight: 800; margin: var(--space-3) 0; }
.summary { font-size: 1.1rem; color: var(--text-muted); max-width: 55ch; }

.tags { display: flex; flex-wrap: wrap; gap: var(--space-2); margin: var(--space-6) 0; }
.links { display: flex; gap: var(--space-4); margin-bottom: var(--space-8); }
.links a { font-size: 0.9rem; color: var(--accent-alt); }

.cover {
  width: 100%;
  height: auto;
  aspect-ratio: 16 / 9;
  object-fit: cover;
  border-radius: var(--radius-lg);
  border: 1px solid var(--surface-border);
  margin-bottom: var(--space-8);
}

.body { max-width: 68ch; padding-bottom: var(--space-12); }
</style>
