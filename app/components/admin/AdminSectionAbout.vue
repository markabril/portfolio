<script setup lang="ts">
import type { Portfolio } from '~~/schema/portfolio'

type Highlight = Portfolio['about']['highlights'][number]

const props = defineProps<{ model: Portfolio['about']; saving?: boolean }>()
const emit = defineEmits<{ save: [Portfolio['about']]; change: [] }>()

const { draft, snapshot } = useSectionDraft(() => props.model)
const touch = () => emit('change')

// The disabled button is not enough: Enter inside a text field submits the form
// too. A submit that is refused here must not reach snapshot(), which moves the
// draft's baseline and would let the save's response overwrite later typing.
function onSubmit() {
  if (props.saving) return
  emit('save', snapshot())
}

// `unit` is optional in the schema: an empty box must mean "no key", not "".
function setUnit(highlight: Highlight, value: string) {
  if (value === '') delete highlight.unit
  else highlight.unit = value
  touch()
}
function addHighlight() {
  draft.value.highlights.push({ value: '', label: '' })
  touch()
}
function removeHighlight(index: number) {
  draft.value.highlights.splice(index, 1)
  touch()
}
</script>

<template>
  <form novalidate @submit.prevent="onSubmit">
    <AdminField id="about-heading" v-model="draft.heading" label="Heading" @update:model-value="touch" />
    <AdminField
      id="about-body"
      v-model="draft.body"
      type="textarea"
      :rows="14"
      label="Body"
      hint="Markdown. Raw HTML is discarded by design."
      @update:model-value="touch"
    />

    <fieldset class="list">
      <legend>Highlights</legend>
      <div v-for="(highlight, i) in draft.highlights" :key="i" class="highlight-row">
        <AdminField :id="`about-highlight-${i}-value`" v-model="highlight.value" :label="`Highlight ${i + 1} value`" @update:model-value="touch" />
        <AdminField
          :id="`about-highlight-${i}-unit`"
          :model-value="highlight.unit ?? ''"
          :label="`Highlight ${i + 1} unit (optional)`"
          @update:model-value="setUnit(highlight, $event)"
        />
        <AdminField :id="`about-highlight-${i}-label`" v-model="highlight.label" :label="`Highlight ${i + 1} label`" @update:model-value="touch" />
        <button type="button" class="remove-highlight" :aria-label="`Remove highlight ${i + 1}`" @click="removeHighlight(i)">Remove</button>
      </div>
      <button type="button" class="add-highlight" @click="addHighlight">Add highlight</button>
    </fieldset>

    <button type="submit" class="save" :disabled="saving">Save</button>
  </form>
</template>

<style scoped>
.list { border: 1px solid var(--surface-border); border-radius: var(--radius-sm); padding: var(--space-4); margin: 0 0 var(--space-4); }
legend { font-size: 0.8rem; color: var(--text-muted); padding: 0 var(--space-2); }
.highlight-row { display: grid; gap: var(--space-2) var(--space-4); grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr)); align-items: end; margin-bottom: var(--space-3); }
.highlight-row > button { justify-self: start; margin-bottom: var(--space-4); }
.add-highlight, .remove-highlight { font: inherit; font-size: 0.85rem; background: none; border: 1px solid var(--surface-border); border-radius: 999px; padding: 0.35rem 0.9rem; color: var(--text); cursor: pointer; }
.save { font: inherit; padding: 0.6rem 1.2rem; border: none; border-radius: 999px; background: var(--accent); color: var(--text-on-accent); cursor: pointer; }
.save:disabled { opacity: 0.6; cursor: default; }
.save:focus-visible, .add-highlight:focus-visible, .remove-highlight:focus-visible { outline: 2px solid var(--accent-alt); outline-offset: 3px; }
</style>
