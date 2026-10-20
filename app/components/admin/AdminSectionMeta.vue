<script setup lang="ts">
import type { Portfolio } from '~~/schema/portfolio'

const props = defineProps<{ model: Portfolio['meta']; saving?: boolean }>()
const emit = defineEmits<{ save: [Portfolio['meta']]; change: [] }>()

// Edit a copy: mutating the prop would change the page's state before the
// server has accepted it, so a rejected save would leave a lie on screen.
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
    <AdminField id="meta-title" v-model="draft.title" label="Browser tab / search title" @update:model-value="touch" />
    <AdminField id="meta-description" v-model="draft.description" type="textarea" :rows="3" label="Search description" @update:model-value="touch" />
    <AdminField id="meta-url" v-model="draft.url" type="url" label="Site address" hint="Used to build absolute links for social previews." @update:model-value="touch" />
    <AdminField id="meta-og-image" v-model="draft.ogImage" label="Social preview image path" hint="e.g. /og.svg — upload the file to the server yourself." @update:model-value="touch" />
    <AdminField id="meta-locale" v-model="draft.locale" label="Language code" hint="Sets the page's lang attribute, e.g. en." @update:model-value="touch" />
    <button type="submit" class="save" :disabled="saving">Save</button>
  </form>
</template>

<style scoped>
.save { font: inherit; padding: 0.6rem 1.2rem; border: none; border-radius: 999px; background: var(--accent); color: var(--text-on-accent); cursor: pointer; }
.save:disabled { opacity: 0.6; cursor: default; }
.save:focus-visible { outline: 2px solid var(--accent-alt); outline-offset: 3px; }
</style>
