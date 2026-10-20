<script setup lang="ts">
// The admin is a tool, not a showcase: no AuroraBackdrop, no GSAP, no reveal
// animation. It reuses the colour tokens so it still feels like the same
// product, and nothing here is indexed.
useHead({
  meta: [{ name: 'robots', content: 'noindex, nofollow' }],
  htmlAttrs: { lang: 'en' },
})
</script>

<template>
  <div class="admin">
    <slot />
  </div>
</template>

<style scoped>
.admin {
  min-height: 100vh;
  background: var(--bg);
  color: var(--text);
  font-family: var(--font-sans);
}
</style>
