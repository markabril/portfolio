<script setup lang="ts">
import type { Certification } from '~~/schema/portfolio'

/* Draft shape: the two optional credential fields are always strings here. */
type CertificationDraft = {
  name: string
  issuer: string
  year: string
  credentialUrl: string
  credentialId: string
}

const props = defineProps<{ model: Certification[]; saving?: boolean }>()
const emit = defineEmits<{ save: [Certification[]]; change: [] }>()

const toDraft = (certs: Certification[]): CertificationDraft[] =>
  certs.map((c) => ({
    name: c.name,
    issuer: c.issuer,
    year: c.year,
    credentialUrl: c.credentialUrl ?? '',
    credentialId: c.credentialId ?? '',
  }))

// Blank optional fields must leave the KEY out: "" fails both z.url() and min(1).
function toCertification(c: CertificationDraft): Certification {
  const credentialUrl = optionalText(c.credentialUrl)
  const credentialId = optionalText(c.credentialId)
  return {
    name: c.name,
    issuer: c.issuer,
    year: c.year,
    ...(credentialUrl ? { credentialUrl } : {}),
    ...(credentialId ? { credentialId } : {}),
  }
}

const { draft, snapshot } = useSectionDraft(() => toDraft(props.model))
const touch = () => emit('change')

const blank = (): CertificationDraft => ({ name: '', issuer: '', year: '', credentialUrl: '', credentialId: '' })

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
  emit('save', snapshot().map(toCertification))
}
</script>

<template>
  <form novalidate @submit.prevent="onSubmit">
    <AdminListRow
      v-for="(cert, index) in draft"
      :key="rowKey(cert)"
      :index="index"
      :count="draft.length"
      :title="cert.name"
      @remove="remove(index)"
      @up="move(index, -1)"
      @down="move(index, 1)"
    >
      <AdminField :id="`certification-${index}-name`" v-model="cert.name" label="Name" @update:model-value="touch" />
      <AdminField :id="`certification-${index}-issuer`" v-model="cert.issuer" label="Issuer" @update:model-value="touch" />
      <AdminField :id="`certification-${index}-year`" v-model="cert.year" label="Year" hint="Four digits, e.g. 2023." @update:model-value="touch" />
      <AdminField :id="`certification-${index}-url`" v-model="cert.credentialUrl" type="url" label="Credential link (optional)" hint="Leave empty if there is no public page." @update:model-value="touch" />
      <AdminField :id="`certification-${index}-id`" v-model="cert.credentialId" label="Credential ID (optional)" @update:model-value="touch" />
    </AdminListRow>

    <div class="actions">
      <button type="button" class="add-item" @click="add">Add certification</button>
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
