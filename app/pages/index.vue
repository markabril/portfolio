<script setup lang="ts">
import { computed } from 'vue'

const portfolio = usePortfolio()

const sections = computed(() => navSections(portfolio))

useHead({ htmlAttrs: { lang: portfolio.meta.locale } })

useSeoMeta({
  title: portfolio.meta.title,
  description: portfolio.meta.description,
  ogTitle: portfolio.meta.title,
  ogDescription: portfolio.meta.description,
  // Social crawlers ignore relative og:image paths.
  ogImage: new URL(portfolio.meta.ogImage, portfolio.meta.url).href,
  ogUrl: portfolio.meta.url,
  ogType: 'website',
  twitterCard: 'summary_large_image',
})
</script>

<template>
  <div>
    <AuroraBackdrop :theme="portfolio.theme" />
    <TheHeader :profile="portfolio.profile" :sections="sections" />

    <main id="main" tabindex="-1">
      <HeroSection :profile="portfolio.profile" />
      <AboutBento :about="portfolio.about" />
      <ProjectsGrid :projects="portfolio.projects" />
      <SkillsSection :groups="portfolio.skills.groups" />
      <TimelineSection :experience="portfolio.experience" :education="portfolio.education" />
      <ContactSection :contact="portfolio.contact" :socials="portfolio.profile.socials" />
    </main>

    <TheFooter :profile="portfolio.profile" />
  </div>
</template>
