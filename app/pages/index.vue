<script setup lang="ts">
import { computed } from 'vue'

const portfolio = usePortfolio()

// Nav is derived from content, never hand-maintained in JSON.
const sections = computed(() =>
  [
    { id: 'about', label: 'About', show: Boolean(portfolio.about.body) },
    { id: 'work', label: 'Work', show: portfolio.projects.some((p) => p.featured) },
    { id: 'stack', label: 'Stack', show: portfolio.skills.groups.length > 0 },
    { id: 'experience', label: 'Experience', show: portfolio.experience.length > 0 },
    { id: 'contact', label: 'Contact', show: true },
  ].filter((section) => section.show).map(({ id, label }) => ({ id, label })),
)

useSeoMeta({
  title: portfolio.meta.title,
  description: portfolio.meta.description,
  ogTitle: portfolio.meta.title,
  ogDescription: portfolio.meta.description,
  ogImage: portfolio.meta.ogImage,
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
