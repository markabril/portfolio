<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import type { Portfolio } from '~~/schema/portfolio'

definePageMeta({ layout: 'admin' })
useSeoMeta({ title: 'Edit content', robots: 'noindex, nofollow' })

const SECTIONS = [
  { id: 'meta', label: 'Site & SEO' },
  { id: 'profile', label: 'Profile' },
  { id: 'about', label: 'About' },
  { id: 'skills', label: 'Skills' },
  { id: 'projects', label: 'Projects' },
  { id: 'experience', label: 'Experience' },
  { id: 'education', label: 'Education' },
  { id: 'certifications', label: 'Certifications' },
  { id: 'contact', label: 'Contact' },
  { id: 'theme', label: 'Theme' },
] as const

type SectionId = (typeof SECTIONS)[number]['id']

const LEAVE_PROMPT = 'You have unsaved changes in this section. Leave without saving?'

const active = ref<SectionId>('meta')
const { content, saving, dirty, issues, load, save, replace, markDirty } = useAdminContent()
const saved = ref(false)
const loading = ref(false)
// Why the content could not be shown: the admin itself is unavailable (503), or
// anything else. Never set for 401, which is a redirect to sign in instead.
const loadError = ref<'unavailable' | 'failed' | null>(null)
const signOutError = ref(false)
// Bumped by a restore. Section forms keep an unsaved draft the incoming content
// deliberately does not overwrite, so a restore remounts them to drop it.
const restoreEpoch = ref(0)
// True while a restore request is in flight. The forms are frozen for that window
// so nothing can be typed or saved into content that is about to be replaced.
const restoring = ref(false)

/*
 * Loading is the FIRST await in setup (Vue loses the component context after
 * one). It never throws: a failure becomes `loadError`, so a broken datastore
 * leaves the owner on a working shell with an explanation instead of on the
 * site's fatal error page. Only 401 leaves, and only toward the sign-in page;
 * a 503 must NOT redirect there, because the sign-in cannot work either.
 *
 * The 401 redirect happens AFTER `await load()` has rejected, and during SSR
 * the Nuxt instance context does not survive an await: a bare `navigateTo`
 * there throws "[nuxt] instance unavailable", setup rejects and Nitro answers
 * 500 instead of redirecting. So the app is captured up front (this runs
 * synchronously inside setup, before the first await) and the redirect is made
 * inside `runWithContext`. Route middleware was the alternative; it would
 * need its own session check in front of the load that already makes one.
 */
const nuxtApp = useNuxtApp()

async function loadContent() {
  loading.value = true
  loadError.value = null
  try {
    await load()
  } catch (error) {
    const code = adminErrorStatus(error)
    if (code === 401) await nuxtApp.runWithContext(() => navigateTo('/admin/login'))
    else loadError.value = code === 503 ? 'unavailable' : 'failed'
  } finally {
    loading.value = false
  }
}

await loadContent()

async function onSave(section: string, value: unknown) {
  if (saving.value || restoring.value) return
  saved.value = false
  try {
    await save(section, value)
    // Only claim the site is up to date if the field holds what was saved: an
    // edit made while the request was in flight is still unsaved.
    saved.value = !dirty.value
  } catch {
    // `issues` already carries what the owner needs to see.
  }
}

// The server has just made a restored revision live. Adopt it, and drop whatever
// the editor was holding for the old copy (see restoreEpoch).
function onRestored(next: Portfolio) {
  replace(next)
  saved.value = false
  restoreEpoch.value++
}

// A 401 from the history panel is the same as one from the load: sign in again.
// Except over unsaved typing: leaving would lose it, and a rejected save keeps
// the owner on the page for the same reason, so the panel tells them instead.
async function onExpired() {
  if (dirty.value) return
  await navigateTo('/admin/login')
}

function onChange() {
  saved.value = false
  markDirty()
}

function switchTo(id: SectionId) {
  // While a save or restore is in flight, `dirty` is still true, so the prompt
  // below would say the work is unsaved when it is being saved. Confirming it
  // would unmount the section and destroy the draft a failed save needs.
  if (saving.value || restoring.value) return
  if (id === active.value) return
  if (dirty.value) {
    if (!confirm(LEAVE_PROMPT)) return
    // The section component is about to unmount, taking its draft with it.
    dirty.value = false
  }
  issues.value = []
  saved.value = false
  active.value = id
}

async function signOut() {
  // Logging out revokes the session, which would 401 a save still in flight.
  if (saving.value || restoring.value) return
  if (dirty.value && !confirm(LEAVE_PROMPT)) return
  signOutError.value = false
  try {
    await $fetch('/api/admin/logout', { method: 'POST' })
  } catch {
    // Still signed in: say so rather than pretending, and stay on the page.
    signOutError.value = true
    return
  }
  dirty.value = false
  await navigateTo('/admin/login')
}

// Browsers only honour this when the page has been interacted with; it is the
// standard "are you sure" on a tab close with unsaved work.
const warn = (event: BeforeUnloadEvent) => {
  if (dirty.value) event.preventDefault()
}
onMounted(() => window.addEventListener('beforeunload', warn))
onBeforeUnmount(() => window.removeEventListener('beforeunload', warn))

// In-app navigation (back button, links) does not fire beforeunload.
onBeforeRouteLeave(() => {
  if (!dirty.value) return true
  return confirm(LEAVE_PROMPT)
})
</script>

<template>
  <main id="main" tabindex="-1" class="editor">
    <header class="bar">
      <h1 class="title">Content</h1>
      <div class="bar-actions">
        <a href="/" target="_blank" rel="noopener noreferrer">
          View site ↗<span class="visually-hidden"> (opens in a new tab)</span>
        </a>
        <button type="button" :disabled="saving || restoring" @click="signOut">Sign out</button>
      </div>
    </header>

    <p v-if="signOutError" class="problem" role="alert">
      Could not sign out. You are still signed in; try again.
    </p>

    <div v-if="loadError" class="problem load-problem">
      <p role="alert">
        <template v-if="loadError === 'unavailable'">
          The admin is unavailable. The content store could not be read, or the admin is not
          configured on this server. Check the server log for the cause.
        </template>
        <template v-else>Could not load the content. Check your connection and try again.</template>
      </p>
      <button type="button" class="retry" :disabled="loading" @click="loadContent">
        {{ loading ? 'Trying…' : 'Try again' }}
      </button>
    </div>

    <div v-else class="body">
      <nav class="section-nav" aria-label="Content sections">
        <button
          v-for="section in SECTIONS"
          :key="section.id"
          type="button"
          :class="{ current: active === section.id }"
          :aria-current="active === section.id ? 'true' : undefined"
          :disabled="saving || restoring"
          @click="switchTo(section.id)"
        >{{ section.label }}</button>
      </nav>

      <section class="panel">
        <p class="status" aria-live="polite">
          <span v-if="saving">Saving…</span>
          <span v-else-if="saved" class="ok">Saved. The site is updated.</span>
        </p>

        <ul v-if="issues.length" class="issues" aria-live="polite">
          <li v-for="issue in issues" :key="issue.path + issue.message">
            <template v-if="issue.path"><strong>{{ issue.path }}</strong>: </template>{{ issue.message }}
          </li>
        </ul>

        <fieldset v-if="content" :key="restoreEpoch" class="sections" :disabled="restoring">
          <AdminSectionMeta v-if="active === 'meta'" :model="content.meta" :saving="saving || restoring" @change="onChange" @save="onSave('meta', $event)" />
          <AdminSectionProfile v-else-if="active === 'profile'" :model="content.profile" :saving="saving || restoring" @change="onChange" @save="onSave('profile', $event)" />
          <AdminSectionAbout v-else-if="active === 'about'" :model="content.about" :saving="saving || restoring" @change="onChange" @save="onSave('about', $event)" />
          <AdminSectionSkills v-else-if="active === 'skills'" :model="content.skills" :saving="saving || restoring" @change="onChange" @save="onSave('skills', $event)" />
          <AdminSectionProjects v-else-if="active === 'projects'" :model="content.projects" :saving="saving || restoring" @change="onChange" @save="onSave('projects', $event)" />
          <AdminSectionExperience v-else-if="active === 'experience'" :model="content.experience" :saving="saving || restoring" @change="onChange" @save="onSave('experience', $event)" />
          <AdminSectionEducation v-else-if="active === 'education'" :model="content.education" :saving="saving || restoring" @change="onChange" @save="onSave('education', $event)" />
          <AdminSectionCertifications v-else-if="active === 'certifications'" :model="content.certifications" :saving="saving || restoring" @change="onChange" @save="onSave('certifications', $event)" />
          <AdminSectionContact v-else-if="active === 'contact'" :model="content.contact" :saving="saving || restoring" @change="onChange" @save="onSave('contact', $event)" />
          <AdminSectionTheme v-else-if="active === 'theme'" :model="content.theme" :saving="saving || restoring" @change="onChange" @save="onSave('theme', $event)" />
        </fieldset>
      </section>

      <AdminTools
        class="tools-slot"
        :saving="saving"
        :dirty="dirty"
        @restoring="restoring = $event"
        @restored="onRestored"
        @expired="onExpired"
      />
    </div>
  </main>
</template>

<style scoped>
.editor { max-width: 1100px; margin: 0 auto; padding: var(--space-6); }
.bar { display: flex; align-items: center; justify-content: space-between; margin-bottom: var(--space-8); }
.title { font-size: 1.3rem; }
.bar-actions { display: flex; gap: var(--space-4); align-items: center; font-size: 0.85rem; }
.bar-actions button,
.retry {
  font: inherit;
  background: none;
  border: 1px solid var(--surface-border);
  border-radius: 999px;
  padding: 0.35rem 0.9rem;
  color: var(--text);
  cursor: pointer;
}
.retry:disabled,
.bar-actions button:disabled,
.section-nav button:disabled { opacity: 0.6; cursor: default; }
.bar-actions button:focus-visible,
.retry:focus-visible,
.section-nav button:focus-visible,
.bar-actions a:focus-visible {
  outline: 2px solid var(--accent-alt);
  outline-offset: 3px;
}

.problem { color: #fca5a5; font-size: 0.9rem; margin: 0 0 var(--space-6); }
.load-problem { display: grid; gap: var(--space-3); justify-items: start; max-width: 60ch; }
.load-problem p { margin: 0; }

.body { display: grid; gap: var(--space-8); }
@media (min-width: 860px) { .body { grid-template-columns: 200px minmax(0, 1fr); } }

.section-nav { display: flex; flex-wrap: wrap; gap: var(--space-2); align-content: start; }
@media (min-width: 860px) { .section-nav { flex-direction: column; flex-wrap: nowrap; } }
.section-nav button {
  font: inherit;
  font-size: 0.85rem;
  text-align: left;
  padding: 0.45rem 0.8rem;
  border-radius: var(--radius-sm);
  border: 1px solid transparent;
  background: none;
  color: var(--text-muted);
  cursor: pointer;
}
.section-nav button.current { background: var(--surface); border-color: var(--surface-border); color: var(--text); }

.panel { min-width: 0; }
.sections { border: 0; margin: 0; padding: 0; min-width: 0; }
@media (min-width: 860px) { .tools-slot { grid-column: 2; margin-top: 0; } }
.status { min-height: 1.2rem; font-size: 0.85rem; margin: 0 0 var(--space-4); }
.ok { color: #86efac; }
.issues { margin: 0 0 var(--space-4); padding-left: 1.1rem; color: #fca5a5; font-size: 0.85rem; }
</style>
