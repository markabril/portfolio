<script setup lang="ts">
import type { Portfolio } from '~~/schema/portfolio'

const props = defineProps<{ model: Portfolio['theme']; saving?: boolean }>()
const emit = defineEmits<{ save: [Portfolio['theme']]; change: [] }>()

const { draft, snapshot } = useSectionDraft(() => props.model)
const touch = () => emit('change')

// The disabled button is not enough: Enter inside a text field submits the form
// too. A submit that is refused here must not reach snapshot(), which moves the
// draft's baseline and would let the save's response overwrite later typing.
function onSubmit() {
  if (props.saving) return
  emit('save', snapshot())
}
</script>

<template>
  <form novalidate @submit.prevent="onSubmit">
    <p class="intro">These drive the whole gradient palette.</p>
    <AdminField id="theme-accent" v-model="draft.accent" type="color" label="Accent colour" @update:model-value="touch" />
    <AdminField id="theme-accent-alt" v-model="draft.accentAlt" type="color" label="Second accent colour" @update:model-value="touch" />
    <button type="submit" class="save" :disabled="saving">Save</button>
  </form>
</template>

<style scoped>
.intro { font-size: 0.85rem; color: var(--text-faint); margin: 0 0 var(--space-4); }
.save { font: inherit; padding: 0.6rem 1.2rem; border: none; border-radius: 999px; background: var(--accent); color: var(--text-on-accent); cursor: pointer; }
.save:disabled { opacity: 0.6; cursor: default; }
.save:focus-visible { outline: 2px solid var(--accent-alt); outline-offset: 3px; }
</style>
