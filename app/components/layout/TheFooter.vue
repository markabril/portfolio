<script setup lang="ts">
import type { Profile } from '~~/schema/portfolio'

defineProps<{ profile: Profile }>()

const year = new Date().getFullYear()
</script>

<template>
  <footer class="footer">
    <div class="container inner">
      <p>© {{ year }} {{ profile.name }}</p>
      <div class="links">
        <a
          v-for="social in profile.socials"
          :key="social.url"
          :href="social.url"
          target="_blank"
          rel="noopener noreferrer"
        >{{ social.label }}<span class="visually-hidden"> (opens in a new tab)</span></a>
      </div>
    </div>
  </footer>
</template>

<style scoped>
.footer { border-top: 1px solid var(--surface-border); padding: var(--space-8) 0; margin-top: var(--space-12); }
.inner { display: flex; justify-content: space-between; gap: var(--space-4); flex-wrap: wrap; }
.footer p { margin: 0; font-size: 0.8rem; color: var(--text-faint); }
.links { display: flex; gap: var(--space-4); }
.links a { font-size: 0.8rem; color: var(--text-muted); }
</style>
