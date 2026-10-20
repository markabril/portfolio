<script setup lang="ts">
import type { EducationEntry } from '~~/schema/portfolio'

const props = defineProps<{ model: EducationEntry[]; saving?: boolean }>()
const emit = defineEmits<{ save: [EducationEntry[]]; change: [] }>()

const { draft, snapshot } = useSectionDraft(() => props.model)
const touch = () => emit('change')

const blank = (): EducationEntry => ({ school: '', credential: '', start: '', end: '' })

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
  emit('save', snapshot())
}
</script>

<template>
  <form novalidate @submit.prevent="onSubmit">
    <AdminListRow
      v-for="(entry, index) in draft"
      :key="rowKey(entry)"
      :index="index"
      :count="draft.length"
      :title="entry.school"
      @remove="remove(index)"
      @up="move(index, -1)"
      @down="move(index, 1)"
    >
      <AdminField :id="`education-${index}-school`" v-model="entry.school" label="School" @update:model-value="touch" />
      <AdminField :id="`education-${index}-credential`" v-model="entry.credential" label="Credential" hint="e.g. BSc Computer Science." @update:model-value="touch" />
      <AdminField :id="`education-${index}-start`" v-model="entry.start" label="Start" hint="e.g. 2014." @update:model-value="touch" />
      <AdminField :id="`education-${index}-end`" v-model="entry.end" label="End" hint="e.g. 2018." @update:model-value="touch" />
    </AdminListRow>

    <div class="actions">
      <button type="button" class="add-item" @click="add">Add education</button>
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
