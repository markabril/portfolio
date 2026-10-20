<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import type { Portfolio } from '~~/schema/portfolio'
import type { ToolsProblem } from '~/utils/admin-tools'

interface Revision {
  id: string
  savedAt: number
}

/*
 * `saving` and `dirty` come from the editor shell: a restore must not land in
 * the middle of a save, and the confirmation should say when it will throw away
 * typing that has not been saved.
 *
 * `restoring` tells the shell a restore request is in flight, so it can freeze
 * the section forms: anything typed in that window would be thrown away by the
 * remount that follows a success.
 *
 * `restored` hands the shell the document the server has just made live, so the
 * editor never keeps showing the copy it held before. `expired` is a 401 from
 * any of this panel's calls; the shell owns the redirect to sign in.
 */
const props = defineProps<{ saving?: boolean; dirty?: boolean }>()
const emit = defineEmits<{ restored: [Portfolio]; expired: []; restoring: [boolean] }>()

const revisions = ref<Revision[]>([])
const loadingRevisions = ref(true)
const revisionsProblem = ref<ToolsProblem | null>(null)

const busy = ref(false)
watch(busy, (value) => emit('restoring', value))
const exporting = ref(false)
const problem = ref<ToolsProblem | null>(null)
const notice = ref('')

const when = (at: number) => new Date(at).toLocaleString()

function report(target: { value: ToolsProblem | null }, found: ToolsProblem) {
  target.value = found
  if (found.expired) emit('expired')
}

/*
 * What a history entry IS: the server snapshots the content that is being
 * REPLACED and stamps it with the moment it was replaced. So an entry dated T is
 * not "the content as of T"; it is the version that was live up until T. Every
 * label below says so, because the owner picks a restore point by that date.
 */
const describeEntry = (at: number) => `the version that was live before ${when(at)}`

/*
 * Loaded after mount rather than awaited in setup: this panel sits beside the
 * editor and must never be able to hold up, or take down, the page that owns
 * the owner's content. A failure is shown here, with a retry.
 */
async function loadRevisions() {
  loadingRevisions.value = true
  revisionsProblem.value = null
  try {
    revisions.value = await $fetch<Revision[]>('/api/admin/revisions')
  } catch (error) {
    report(revisionsProblem, describeRevisionsFailure(error, props.dirty))
  } finally {
    loadingRevisions.value = false
  }
}

onMounted(loadRevisions)

/*
 * Export hands back exactly the shape portfolio.json holds (see
 * serializePortfolio), fetched when the button is pressed so it is what the
 * server holds now, not what the editor loaded earlier.
 */
async function exportJson() {
  if (exporting.value) return
  exporting.value = true
  problem.value = null
  notice.value = ''
  try {
    const content = await $fetch<Portfolio>('/api/admin/content')
    const blob = new Blob([serializePortfolio(content)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'portfolio.json'
    // Some browsers only follow a link that is in the document.
    document.body.appendChild(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 0)
    notice.value = 'Exported portfolio.json.'
  } catch (error) {
    // The download is only started after the fetch succeeded, so a failure
    // here never leaves a half-written file behind.
    report(problem, describeExportFailure(error, props.dirty))
  } finally {
    exporting.value = false
  }
}

/*
 * Restore REPLACES the live content, so it asks first. A refusal at any point
 * (declined, 4xx, 5xx, network) emits nothing, which is what keeps the editor
 * showing exactly what it showed before: only a success reaches the shell.
 */
async function restore(revision: Revision) {
  if (busy.value || props.saving) return
  const entry = describeEntry(revision.savedAt)
  const warning = props.dirty ? ' Your unsaved edits in the editor will be lost.' : ''
  const undo = ' What it replaces is kept in the list, so you can undo this by restoring that entry.'
  if (!confirm(`Replace the live content with ${entry}? The site changes immediately.${undo}${warning}`)) {
    return
  }

  busy.value = true
  problem.value = null
  notice.value = ''
  let restored: Portfolio
  try {
    restored = await $fetch<Portfolio>('/api/admin/restore', { method: 'POST', body: { id: revision.id } })
  } catch (error) {
    const found = describeRestoreFailure(error, props.dirty)
    report(problem, found)
    busy.value = false
    // A 404 means the list on screen is out of date.
    if (found.stale) await loadRevisions()
    return
  }

  emit('restored', restored)
  notice.value = `Restored ${entry}. The site is updated. What it replaced is now the newest entry in the list, so you can undo this.`
  busy.value = false
  await loadRevisions()
}
</script>

<template>
  <section class="tools" aria-labelledby="tools-heading">
    <h2 id="tools-heading">Backup and history</h2>

    <p class="note">
      Export writes the same file the site was built from. Keep it somewhere safe —
      the server's data folder is the only other copy.
    </p>
    <button type="button" class="export" :disabled="exporting" @click="exportJson">
      Export content as JSON
    </button>

    <p class="tools-status" role="status">
      <template v-if="busy">Restoring…</template>
      <template v-else-if="notice">{{ notice }}</template>
    </p>

    <div v-if="problem" class="tools-problem" role="alert">
      <p>{{ problem.message }}</p>
      <ul v-if="problem.issues.length" class="tools-issues">
        <li v-for="issue in problem.issues" :key="issue.path + issue.message">
          <template v-if="issue.path"><strong>{{ issue.path }}</strong>: </template>{{ issue.message }}
        </li>
      </ul>
    </div>

    <h3 id="revisions-heading">Earlier versions</h3>
    <p class="note">
      Each entry is the version that was live before the date shown, kept when it was replaced.
    </p>
    <!-- The list stays mounted while it refreshes, so a focused Restore button is not lost. -->
    <p v-if="loadingRevisions && !revisions.length" class="note revisions-loading">Loading saved versions…</p>
    <div v-if="revisionsProblem" class="tools-problem">
      <p role="alert">{{ revisionsProblem.message }}</p>
      <button type="button" class="revisions-retry" @click="loadRevisions">Try again</button>
    </div>
    <p v-else-if="!loadingRevisions && !revisions.length" class="note">No earlier versions yet.</p>
    <ul v-if="revisions.length" class="revisions" aria-labelledby="revisions-heading">
      <li v-for="revision in revisions" :key="revision.id" class="revision">
        <span>Before {{ when(revision.savedAt) }}</span>
        <button
          type="button"
          class="restore"
          :disabled="busy || saving"
          :aria-label="`Restore ${describeEntry(revision.savedAt)}`"
          @click="restore(revision)"
        >
          Restore
        </button>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.tools { margin-top: var(--space-12); border-top: 1px solid var(--surface-border); padding-top: var(--space-6); }
h2 { font-size: 1rem; margin-bottom: var(--space-2); }
h3 { font-size: 0.85rem; color: var(--text-muted); margin: var(--space-6) 0 var(--space-2); }
.note { font-size: 0.8rem; color: var(--text-muted); max-width: 60ch; }
.tools-status { min-height: 1.2rem; font-size: 0.85rem; margin: var(--space-3) 0 0; color: #86efac; }
.tools-problem { color: #fca5a5; font-size: 0.85rem; display: grid; gap: var(--space-2); justify-items: start; max-width: 60ch; margin: var(--space-3) 0; }
.tools-problem p { margin: 0; }
.tools-issues { margin: 0; padding-left: 1.1rem; }
.revisions { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-2); }
.revision { display: flex; align-items: center; justify-content: space-between; font-size: 0.85rem; max-width: 420px; }
button { font: inherit; font-size: 0.8rem; padding: 0.4rem 0.9rem; border-radius: 999px; border: 1px solid var(--surface-border); background: none; color: var(--text); cursor: pointer; }
button:disabled { opacity: 0.6; cursor: default; }
button:focus-visible { outline: 2px solid var(--accent-alt); outline-offset: 3px; }
</style>
