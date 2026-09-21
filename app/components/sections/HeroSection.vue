<script setup lang="ts">
import type { Profile } from '~~/schema/portfolio'
import { onMounted, onUnmounted, ref } from 'vue'

defineProps<{ profile: Profile }>()

const root = ref<HTMLElement | null>(null)
let ctx: { revert: () => void } | undefined

// Magnetic pull on the hero buttons; no-ops on touch and under reduced motion.
useMagnetic(root)

onMounted(() => {
  const { $gsap } = useNuxtApp() as unknown as { $gsap: typeof import('gsap').gsap }
  // Two different guards, two different jobs:
  // - `!$gsap`: the .client plugin does not run in the test environment, so
  //   without this the call throws on mount. It also fails safe in production.
  // - `useReducedMotion()`: the single seam for reading the motion preference
  //   (Task 6). Read it through the composable, never off `$reducedMotion`
  //   directly — one readable path, and it is the only one tests can mock.
  if (!$gsap || useReducedMotion() || !root.value) return

  ctx = $gsap.context(() => {
    $gsap.from('[data-hero-line]', {
      opacity: 0, yPercent: 110, duration: 0.9, ease: 'power4.out', stagger: 0.09,
    })
    $gsap.from('[data-hero-fade]', {
      opacity: 0, y: 18, duration: 0.7, ease: 'power3.out', stagger: 0.08, delay: 0.35,
    })
  }, root.value)
})

onUnmounted(() => ctx?.revert())
</script>

<template>
  <section id="top" ref="root" class="hero">
    <div class="container">
      <AvailabilityBadge data-hero-fade :availability="profile.availability" />

      <h1 class="display">
        <span class="line"><span data-hero-line>{{ profile.role.split(' ')[0] }}</span></span>
        <!--
          Vue's default template whitespace strategy ("condense") strips a
          whitespace-only text node between two elements entirely when it
          contains a newline — it does not collapse it to a single space.
          Without this, `h1.textContent` reads "Full-stackdeveloper" with no
          separator at all, which no amount of collapsing whitespace in a test
          assertion can repair. This span injects a real space character into
          the DOM/accessible text while staying out of the visual flow via
          `position: absolute`, so the two-line wipe reveal is untouched.
        -->
        <span class="visually-hidden">{{ ' ' }}</span>
        <span class="line">
          <span data-hero-line>{{ profile.role.split(' ').slice(1).join(' ') }}</span>
        </span>
      </h1>

      <p data-hero-fade class="who">{{ profile.name }} — {{ profile.location }}</p>
      <p data-hero-fade class="tagline">{{ profile.tagline }}</p>

      <div data-hero-fade class="actions">
        <a href="#work" class="btn btn--primary" data-magnetic>View work</a>
        <a :href="profile.resumeUrl" class="btn" data-magnetic download>Résumé</a>
      </div>

      <div data-hero-fade class="socials">
        <a
          v-for="social in profile.socials"
          :key="social.url"
          :href="social.url"
          target="_blank"
          rel="noopener noreferrer"
        >{{ social.label }}<span class="visually-hidden"> (opens in a new tab)</span></a>
      </div>
    </div>
  </section>
</template>

<style scoped>
.hero { padding: var(--space-20) 0 var(--space-12); }

.display {
  font-size: clamp(2.75rem, 11vw, 6.5rem);
  font-weight: 800;
  letter-spacing: -0.045em;
  line-height: 0.95;
  margin: var(--space-4) 0 var(--space-6);
  color: var(--text);
}

@supports ((background-clip: text) or (-webkit-background-clip: text)) {
  .display {
    background: linear-gradient(100deg, #fff 10%, var(--accent) 55%, var(--accent-alt));
    -webkit-background-clip: text;
    background-clip: text;
    color: transparent;
  }
}

/* Clips the line as it rises, so the reveal reads as a wipe. */
.line { display: block; overflow: hidden; }
.line > span { display: block; overflow-wrap: break-word; }

/* Injects a real space between the two `.line` words for accessible/DOM
   text without affecting the visual two-line layout (see comment in template). */
.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

.who { font-family: var(--font-mono); font-size: 0.85rem; color: var(--text-muted); margin: 0; }
.tagline { font-size: clamp(1rem, 2.4vw, 1.25rem); color: var(--text-muted); max-width: 42ch; }

.actions { display: flex; gap: var(--space-3); flex-wrap: wrap; margin-top: var(--space-8); }

.btn {
  display: inline-flex;
  align-items: center;
  border-radius: 999px;
  padding: 0.7rem 1.4rem;
  font-size: 0.9rem;
  text-decoration: none;
  border: 1px solid var(--surface-border);
  transition: background-color 0.2s ease, border-color 0.2s ease;
}
/*
 * No hover `transform` here: useMagnetic writes an inline transform on these
 * elements, and a CSS rule fighting it produces visible jitter.
 */
.btn:hover { background: var(--surface); }
.btn--primary { background: var(--accent); border-color: transparent; color: #fff; }
.btn--primary:hover { background: var(--accent); }

.socials { display: flex; gap: var(--space-4); margin-top: var(--space-8); }
.socials a { font-size: 0.85rem; color: var(--text-muted); }
.socials a:hover { color: var(--text); }
</style>
