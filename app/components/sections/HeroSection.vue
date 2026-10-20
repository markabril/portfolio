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

  // main.css owns the from-state for [data-hero-line]/[data-hero-fade]
  // under html.motion-ready (I2 fix), the same pattern as useReveal (C1):
  // `.to()` animates up to the visible end state; `.from()` would tween
  // from the already-applied CSS from-state back to itself (0 -> 0).
  ctx = $gsap.context(() => {
    $gsap.to('[data-hero-line]', {
      opacity: 1, yPercent: 0, duration: 0.9, ease: 'power4.out', stagger: 0.09,
    })
    $gsap.to('[data-hero-fade]', {
      opacity: 1, y: 0, duration: 0.7, ease: 'power3.out', stagger: 0.08, delay: 0.35,
    })
  }, root.value)
})

onUnmounted(() => ctx?.revert())
</script>

<template>
  <section id="top" ref="root" class="hero">
    <div class="container layout">
      <div class="intro">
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

      <!--
        Intrinsic size reserves the box before the portrait loads; the CSS
        aspect-ratio governs the rendered shape. Swap public/avatar.svg for a
        real photo (or point profile.avatar at one) — nothing here is hardcoded.
      -->
      <div data-hero-fade class="portrait-frame">
        <img
          class="portrait"
          :src="profile.avatar"
          :alt="`${profile.name}, ${profile.role}`"
          width="640"
          height="800"
          decoding="async"
        />
      </div>
    </div>
  </section>
</template>

<style scoped>
.hero { padding: var(--space-20) 0 var(--space-12); }

/*
 * Single column on phones (portrait first would push the headline below the
 * fold, so it stays after the intro in DOM order and simply stacks).
 */
.layout { display: grid; gap: var(--space-8); align-items: center; }

@media (min-width: 900px) {
  .layout { grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr); gap: var(--space-12); }
}

.portrait-frame {
  position: relative;
  justify-self: start;
  width: min(320px, 78%);
  border-radius: var(--radius-lg);
  border: 1px solid var(--surface-border);
  background: var(--surface);
  padding: var(--space-2);
  backdrop-filter: blur(12px);
}

@media (min-width: 900px) {
  .portrait-frame { justify-self: center; width: min(360px, 100%); }
}

/*
 * The glow is a static blurred layer behind the frame — it is never animated,
 * so it costs nothing per frame (see the transform/opacity rule).
 */
.portrait-frame::before {
  content: '';
  position: absolute;
  inset: -18%;
  z-index: -1;
  background: radial-gradient(circle at 30% 25%, var(--accent), transparent 62%),
              radial-gradient(circle at 75% 80%, var(--accent-alt), transparent 60%);
  filter: blur(46px);
  opacity: 0.55;
}

.portrait {
  display: block;
  width: 100%;
  height: auto;
  aspect-ratio: 4 / 5;
  object-fit: cover;
  border-radius: calc(var(--radius-lg) - 4px);
}

@media (max-width: 720px) {
  .portrait-frame::before { filter: blur(32px); opacity: 0.4; }
}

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
    background: linear-gradient(100deg, var(--text) 10%, var(--accent) 55%, var(--accent-alt));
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
.btn:hover { background: var(--surface-hover); }
.btn--primary { background: var(--accent); border-color: transparent; color: var(--text-on-accent); }
.btn--primary:hover { background: var(--accent); }

.socials { display: flex; gap: var(--space-4); margin-top: var(--space-8); }
.socials a { font-size: 0.85rem; color: var(--text-muted); }
.socials a:hover { color: var(--text); }
</style>
