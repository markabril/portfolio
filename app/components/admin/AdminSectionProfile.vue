<script setup lang="ts">
import type { Portfolio } from '~~/schema/portfolio'

const props = defineProps<{ model: Portfolio['profile']; saving?: boolean }>()
const emit = defineEmits<{ save: [Portfolio['profile']]; change: [] }>()

const { draft, snapshot } = useSectionDraft(() => props.model)
const touch = () => emit('change')

// The disabled button is not enough: Enter inside a text field submits the form
// too. A submit that is refused here must not reach snapshot(), which moves the
// draft's baseline and would let the save's response overwrite later typing.
function onSubmit() {
  if (props.saving) return
  emit('save', snapshot())
}

const STATUSES = [
  { value: 'open', text: 'Open to work' },
  { value: 'limited', text: 'Limited availability' },
  { value: 'closed', text: 'Not available' },
] as const

function addSocial() {
  draft.value.socials.push({ platform: '', label: '', url: 'https://' })
  touch()
}
function removeSocial(index: number) {
  draft.value.socials.splice(index, 1)
  touch()
}
</script>

<template>
  <form novalidate @submit.prevent="onSubmit">
    <AdminField id="profile-name" v-model="draft.name" label="Name" @update:model-value="touch" />
    <AdminField id="profile-initials" v-model="draft.initials" label="Initials" hint="Up to 3 characters." @update:model-value="touch" />
    <AdminField id="profile-role" v-model="draft.role" label="Role" @update:model-value="touch" />
    <AdminField id="profile-tagline" v-model="draft.tagline" label="Tagline" @update:model-value="touch" />
    <AdminField id="profile-location" v-model="draft.location" label="Location" @update:model-value="touch" />
    <AdminField id="profile-avatar" v-model="draft.avatar" label="Avatar image path" hint="e.g. /avatar.jpg — upload the file to the server yourself." @update:model-value="touch" />
    <AdminField id="profile-resume" v-model="draft.resumeUrl" label="Resume link" hint="A path such as /resume.pdf, or a full address." @update:model-value="touch" />

    <div class="field">
      <label for="profile-availability-status">Availability</label>
      <select id="profile-availability-status" v-model="draft.availability.status" @change="touch">
        <option v-for="s in STATUSES" :key="s.value" :value="s.value">{{ s.text }}</option>
      </select>
    </div>
    <AdminField id="profile-availability-label" v-model="draft.availability.label" label="Availability label" hint="The wording shown on the badge." @update:model-value="touch" />

    <fieldset class="list">
      <legend>Social links</legend>
      <div v-for="(social, i) in draft.socials" :key="i" class="social-row">
        <AdminField :id="`profile-social-${i}-platform`" v-model="social.platform" :label="`Social ${i + 1} platform`" @update:model-value="touch" />
        <AdminField :id="`profile-social-${i}-label`" v-model="social.label" :label="`Social ${i + 1} label`" @update:model-value="touch" />
        <AdminField :id="`profile-social-${i}-url`" v-model="social.url" type="url" :label="`Social ${i + 1} address`" @update:model-value="touch" />
        <button type="button" class="remove-social" :aria-label="`Remove social ${i + 1}`" @click="removeSocial(i)">Remove</button>
      </div>
      <button type="button" class="add-social" @click="addSocial">Add social link</button>
    </fieldset>

    <button type="submit" class="save" :disabled="saving">Save</button>
  </form>
</template>

<style scoped>
.field { display: grid; gap: var(--space-1); margin-bottom: var(--space-4); }
label { font-size: 0.8rem; color: var(--text-muted); }
select { font: inherit; padding: 0.55rem 0.75rem; border-radius: var(--radius-sm); border: 1px solid var(--surface-border); background: var(--bg); color: var(--text); }
select:focus-visible { outline: 2px solid var(--accent-alt); outline-offset: 2px; }
.list { border: 1px solid var(--surface-border); border-radius: var(--radius-sm); padding: var(--space-4); margin: 0 0 var(--space-4); }
legend { font-size: 0.8rem; color: var(--text-muted); padding: 0 var(--space-2); }
.social-row { display: grid; gap: var(--space-2) var(--space-4); grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr)); align-items: end; margin-bottom: var(--space-3); }
.social-row > button { justify-self: start; margin-bottom: var(--space-4); }
.add-social, .remove-social { font: inherit; font-size: 0.85rem; background: none; border: 1px solid var(--surface-border); border-radius: 999px; padding: 0.35rem 0.9rem; color: var(--text); cursor: pointer; }
.save { font: inherit; padding: 0.6rem 1.2rem; border: none; border-radius: 999px; background: var(--accent); color: var(--text-on-accent); cursor: pointer; }
.save:disabled { opacity: 0.6; cursor: default; }
.save:focus-visible, .add-social:focus-visible, .remove-social:focus-visible { outline: 2px solid var(--accent-alt); outline-offset: 3px; }
</style>
