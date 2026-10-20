<script setup lang="ts">
import type { ExperienceEntry } from '~~/schema/portfolio'

/*
 * Draft shape: `end` is text ('' while the job is current), and the two lists
 * are text boxes. Highlights are one per line because a highlight is a
 * sentence and may contain commas; tech names do not, so they use commas.
 */
type ExperienceDraft = Omit<ExperienceEntry, 'end' | 'highlights' | 'tech'> & {
  end: string
  highlights: string
  tech: string
}

const props = defineProps<{ model: ExperienceEntry[]; saving?: boolean }>()
const emit = defineEmits<{ save: [ExperienceEntry[]]; change: [] }>()

const toDraft = (entries: ExperienceEntry[]): ExperienceDraft[] =>
  entries.map((e) => ({
    ...e,
    end: e.end ?? '',
    highlights: e.highlights.join('\n'),
    tech: e.tech.join(', '),
  }))

const toEntry = (e: ExperienceDraft): ExperienceEntry => ({
  company: e.company,
  role: e.role,
  start: e.start,
  // The schema says null, not "", for a current job.
  end: optionalText(e.end) ?? null,
  location: e.location,
  highlights: splitLines(e.highlights),
  tech: splitCommas(e.tech),
})

const { draft, snapshot } = useSectionDraft(() => toDraft(props.model))
const touch = () => emit('change')

const blank = (): ExperienceDraft => ({
  company: '',
  role: '',
  start: '',
  end: '',
  location: '',
  highlights: '',
  tech: '',
})

function add() {
  draft.value.push(blank())
  touch()
}
function remove(index: number) {
  draft.value.splice(index, 1)
  touch()
}
function move(index: number, by: number) {
  if (moveItem(draft.value, index, by)) touch()
}

function onSubmit() {
  if (props.saving) return
  emit('save', snapshot().map(toEntry))
}
</script>

<template>
  <form novalidate @submit.prevent="onSubmit">
    <AdminListRow
      v-for="(entry, index) in draft"
      :key="rowKey(entry)"
      :index="index"
      :count="draft.length"
      :title="entry.company"
      @remove="remove(index)"
      @up="move(index, -1)"
      @down="move(index, 1)"
    >
      <AdminField :id="`experience-${index}-company`" v-model="entry.company" label="Company" @update:model-value="touch" />
      <AdminField :id="`experience-${index}-role`" v-model="entry.role" label="Role" @update:model-value="touch" />
      <AdminField :id="`experience-${index}-start`" v-model="entry.start" label="Start" hint="YYYY or YYYY-MM, e.g. 2022-01." @update:model-value="touch" />
      <AdminField :id="`experience-${index}-end`" v-model="entry.end" label="End" hint="YYYY or YYYY-MM. Leave empty if you still work here: it shows as Present." @update:model-value="touch" />
      <AdminField :id="`experience-${index}-location`" v-model="entry.location" label="Location" @update:model-value="touch" />
      <AdminField :id="`experience-${index}-highlights`" v-model="entry.highlights" type="textarea" :rows="5" label="Highlights" hint="One per line." @update:model-value="touch" />
      <AdminField :id="`experience-${index}-tech`" v-model="entry.tech" label="Tech" hint="Separate with commas." @update:model-value="touch" />
    </AdminListRow>

    <div class="actions">
      <button type="button" class="add-item" @click="add">Add experience</button>
      <button type="submit" class="save" :disabled="saving">Save</button>
    </div>
  </form>
</template>

<style scoped>
.actions { display: flex; gap: var(--space-2); flex-wrap: wrap; }
.add-item { font: inherit; font-size: 0.85rem; background: none; border: 1px solid var(--surface-border); border-radius: 999px; padding: 0.35rem 0.9rem; color: var(--text); cursor: pointer; }
.save { font: inherit; padding: 0.6rem 1.2rem; border: none; border-radius: 999px; background: var(--accent); color: var(--text-on-accent); cursor: pointer; }
.save:disabled { opacity: 0.6; cursor: default; }
.save:focus-visible, .add-item:focus-visible { outline: 2px solid var(--accent-alt); outline-offset: 3px; }
</style>
