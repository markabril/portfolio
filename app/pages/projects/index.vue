<script setup lang="ts">
const portfolio = await usePortfolio()

useHead({ htmlAttrs: { lang: () => portfolio.value.meta.locale } })

useSeoMeta({
  title: () => `All work — ${portfolio.value.profile.name}`,
  description: () => `Every project by ${portfolio.value.profile.name}.`,
  ogTitle: () => `All work — ${portfolio.value.profile.name}`,
  ogType: 'website',
  // Social crawlers ignore relative og:image paths.
  ogImage: () => new URL(portfolio.value.meta.ogImage, portfolio.value.meta.url).href,
  ogUrl: () => new URL('/projects', portfolio.value.meta.url).href,
})
</script>

<template>
  <div>
    <a href="#main" class="skip-link">Skip to content</a>
    <AuroraBackdrop :theme="portfolio.theme" />

    <header class="topbar">
      <div class="container">
        <NuxtLink to="/" class="back">← Home</NuxtLink>
      </div>
    </header>

    <main id="main" tabindex="-1" class="container">
      <h1 class="title">All work</h1>
      <div class="grid">
        <GlassCard v-for="project in portfolio.projects" :key="project.slug">
          <ProjectTile :project="project" />
        </GlassCard>
      </div>
    </main>

    <TheFooter :profile="portfolio.profile" />
  </div>
</template>

<style scoped>
.topbar { padding: var(--space-6) 0; }
.back { font-size: 0.85rem; color: var(--text-muted); text-decoration: none; }
.title { font-size: clamp(2rem, 6vw, 3rem); font-weight: 800; margin: var(--space-4) 0 var(--space-8); }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: var(--space-4); padding-bottom: var(--space-12); }
</style>
