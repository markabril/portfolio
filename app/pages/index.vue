<script setup lang="ts">
import { computed } from 'vue'

const portfolio = await usePortfolio()

const sections = computed(() => navSections(portfolio.value))

useHead({ htmlAttrs: { lang: () => portfolio.value.meta.locale } })

useSeoMeta({
  title: () => portfolio.value.meta.title,
  description: () => portfolio.value.meta.description,
  ogTitle: () => portfolio.value.meta.title,
  ogDescription: () => portfolio.value.meta.description,
  // Social crawlers ignore relative og:image paths.
  ogImage: () => new URL(portfolio.value.meta.ogImage, portfolio.value.meta.url).href,
  ogUrl: () => portfolio.value.meta.url,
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
      <TimelineSection
        :experience="portfolio.experience"
        :education="portfolio.education"
        :certifications="portfolio.certifications"
      />
      <ContactSection :contact="portfolio.contact" :socials="portfolio.profile.socials" />
    </main>

    <TheFooter :profile="portfolio.profile" />
  </div>
</template>
