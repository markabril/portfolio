<script setup lang="ts">
import type { Portfolio } from '~~/schema/portfolio'

const props = defineProps<{ model: Portfolio['contact']; saving?: boolean }>()
const emit = defineEmits<{ save: [Portfolio['contact']]; change: [] }>()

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
    <AdminField id="contact-heading" v-model="draft.heading" label="Heading" @update:model-value="touch" />
    <AdminField id="contact-body" v-model="draft.body" type="textarea" :rows="3" label="Intro text" @update:model-value="touch" />
    <AdminField id="contact-email" v-model="draft.email" type="email" label="Where messages are delivered" hint="Also the address shown as the fallback link." @update:model-value="touch" />
    <AdminField id="contact-success" v-model="draft.successMessage" label="Message shown after sending" @update:model-value="touch" />
    <button type="submit" class="save" :disabled="saving">Save</button>
  </form>
</template>

<style scoped>
.save { font: inherit; padding: 0.6rem 1.2rem; border: none; border-radius: 999px; background: var(--accent); color: var(--text-on-accent); cursor: pointer; }
.save:disabled { opacity: 0.6; cursor: default; }
.save:focus-visible { outline: 2px solid var(--accent-alt); outline-offset: 3px; }
</style>
