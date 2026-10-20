<script setup lang="ts">
import type { Certification, EducationEntry, ExperienceEntry } from '~~/schema/portfolio'
import { onMounted, onUnmounted, ref } from 'vue'
import { formatPeriod } from '~/utils/format-period'

defineProps<{
  experience: ExperienceEntry[]
  education: EducationEntry[]
  certifications: Certification[]
}>()

const root = ref<HTMLElement | null>(null)
const railWrap = ref<HTMLElement | null>(null)
useReveal(root)

let ctx: { revert: () => void } | undefined

onMounted(() => {
  const { $gsap } = useNuxtApp() as unknown as { $gsap: typeof import('gsap').gsap }
  // Two different guards, two different jobs:
  // - `!$gsap`: the .client plugin does not run in the test environment, so
  //   without this the call throws on mount. It also fails safe in production.
  // - `useReducedMotion()`: the single seam for reading the motion preference
  //   (Task 6). Read it through the composable, never off `$reducedMotion`
  //   directly — one readable path, and it is the only one tests can mock.
  if (!$gsap || useReducedMotion() || !root.value || !railWrap.value) return

  ctx = $gsap.context(() => {
    // scaleY is a transform, so the line draw stays on the compositor.
    // Trigger is `.rail-wrap`, not the whole section (Minor fix): the
    // section also contains the Education list below the rail, so using
    // the whole section as the trigger stretched the scrub's start/end
    // range across content the rail doesn't even run alongside, making the
    // rail finish drawing long before the user scrolls past it.
    $gsap.from('.rail-fill', {
      scaleY: 0,
      transformOrigin: 'top center',
      ease: 'none',
      scrollTrigger: { trigger: railWrap.value!, start: 'top 70%', end: 'bottom 80%', scrub: 0.5 },
    })
  }, root.value)
})

onUnmounted(() => ctx?.revert())
</script>

<template>
  <section id="experience" ref="root" class="section">
    <div class="container">
      <p class="section-label">Experience</p>

      <div ref="railWrap" class="rail-wrap">
        <div class="rail" aria-hidden="true"><div class="rail-fill" /></div>

        <ol class="entries">
          <li v-for="role in experience" :key="`${role.company}-${role.start}`" data-reveal class="entry">
            <p class="period">{{ formatPeriod(role.start, role.end) }}</p>
            <h3 class="role">{{ role.role }}</h3>
            <p class="company">{{ role.company }} · {{ role.location }}</p>
            <ul class="highlights">
              <li v-for="highlight in role.highlights" :key="highlight">{{ highlight }}</li>
            </ul>
            <div class="tags">
              <TagChip v-for="tech in role.tech" :key="tech" :label="tech" />
            </div>
          </li>
        </ol>
      </div>

      <template v-if="education.length">
        <p class="section-label education-label">Education</p>
        <ol class="entries">
          <li v-for="entry in education" :key="entry.school" data-reveal class="entry entry--plain">
            <p class="period">{{ formatPeriod(entry.start, entry.end) }}</p>
            <h3 class="role">{{ entry.credential }}</h3>
            <p class="company">{{ entry.school }}</p>
          </li>
        </ol>
      </template>

      <template v-if="certifications.length">
        <p class="section-label education-label">Certifications</p>
        <ol class="entries certifications">
          <li
            v-for="cert in certifications"
            :key="`${cert.issuer}-${cert.name}`"
            data-reveal
            class="entry entry--plain"
          >
            <p class="period">{{ cert.year }}</p>
            <h3 class="role">{{ cert.name }}</h3>
            <p class="company">{{ cert.issuer }}</p>
            <p v-if="cert.credentialId" class="credential-id">ID: {{ cert.credentialId }}</p>
            <!-- Not every credential has a public verification page. -->
            <a
              v-if="cert.credentialUrl"
              :href="cert.credentialUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="verify"
            >Verify ↗<span class="visually-hidden"> (opens in a new tab)</span></a>
          </li>
        </ol>
      </template>
    </div>
  </section>
</template>

<style scoped>
.rail-wrap { position: relative; }

.rail {
  position: absolute;
  left: 0;
  top: 0.4rem;
  bottom: 0.4rem;
  width: 1px;
  background: var(--surface-border);
}
.rail-fill {
  position: absolute;
  inset: 0;
  background: linear-gradient(to bottom, var(--accent), var(--accent-alt));
  will-change: transform;
}

.entries { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-8); }

.entry { padding-left: var(--space-6); position: relative; }
.entry::before {
  content: '';
  position: absolute;
  left: -3px;
  top: 0.55rem;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--accent);
}
.entry--plain { padding-left: var(--space-6); }
.entry--plain::before { background: var(--text-faint); }

.period { font-family: var(--font-mono); font-size: 0.75rem; color: var(--text-faint); margin: 0 0 var(--space-1); }
.role { font-size: 1.05rem; }
.company { font-size: 0.85rem; color: var(--text-muted); margin: var(--space-1) 0 var(--space-3); }

.highlights { margin: 0 0 var(--space-3); padding-left: 1.1rem; color: var(--text-muted); font-size: 0.875rem; }
.highlights li { margin-bottom: var(--space-1); }

.tags { display: flex; flex-wrap: wrap; gap: var(--space-2); }
.education-label { margin-top: var(--space-12); }

.credential-id {
  font-family: var(--font-mono);
  font-size: 0.75rem;
  color: var(--text-faint);
  margin: 0 0 var(--space-2);
}
.verify { font-size: 0.8rem; color: var(--accent-alt); }
.verify:hover { color: var(--text); }
</style>
