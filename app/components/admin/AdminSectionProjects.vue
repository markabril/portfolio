<script setup lang="ts">
import type { Project } from '~~/schema/portfolio'

/*
 * The draft is not shaped exactly like the schema: `year` is typed into a text
 * box, `tags` is one comma-separated line, and the optional links are plain
 * strings. `toProject` converts back on save, which is where "blank" becomes
 * "absent" for the optional links.
 */
type ProjectDraft = Omit<Project, 'year' | 'tags' | 'links'> & {
  year: string
  tags: string
  links: { live: string; repo: string }
}

const props = defineProps<{ model: Project[]; saving?: boolean }>()
const emit = defineEmits<{ save: [Project[]]; change: [] }>()

const toDraft = (projects: Project[]): ProjectDraft[] =>
  projects.map((p) => ({
    ...p,
    year: String(p.year),
    tags: p.tags.join(', '),
    links: { live: p.links.live ?? '', repo: p.links.repo ?? '' },
  }))

function toProject(p: ProjectDraft): Project {
  const year = p.year.trim()
  const live = optionalText(p.links.live)
  const repo = optionalText(p.links.repo)
  return {
    slug: p.slug,
    title: p.title,
    summary: p.summary,
    // The schema wants an integer. Anything that is not whole digits is kept as
    // typed so the server rejects it with a message the owner can read, rather
    // than this form quietly turning "last year" into NaN or 0.
    year: /^\d+$/.test(year) ? Number(year) : (year as unknown as number),
    role: p.role,
    featured: p.featured,
    size: p.size,
    tags: splitCommas(p.tags),
    cover: { src: p.cover.src, alt: p.cover.alt },
    links: { ...(live ? { live } : {}), ...(repo ? { repo } : {}) },
    body: p.body,
  }
}

const { draft, snapshot } = useSectionDraft(() => toDraft(props.model))
const touch = () => emit('change')

// Every required key present, so a new row fails validation only on content the
// owner can see and fill in. `year` starts as '' (not a number) on purpose: it
// is rejected until they type one, instead of silently saving a made-up year.
const blank = (): ProjectDraft => ({
  slug: '',
  title: '',
  summary: '',
  year: '',
  role: '',
  featured: false,
  size: 'standard',
  tags: '',
  cover: { src: '', alt: '' },
  links: { live: '', repo: '' },
  body: '',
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
  // A save is already on its way: swallowing this submit keeps the draft from
  // being marked as handed over when the shell is going to discard it.
  if (props.saving) return
  emit('save', snapshot().map(toProject))
}
</script>

<template>
  <form novalidate @submit.prevent="onSubmit">
    <AdminListRow
      v-for="(project, index) in draft"
      :key="rowKey(project)"
      :index="index"
      :count="draft.length"
      :title="project.title"
      @remove="remove(index)"
      @up="move(index, -1)"
      @down="move(index, 1)"
    >
      <AdminField :id="`project-${index}-title`" v-model="project.title" label="Title" @update:model-value="touch" />
      <AdminField :id="`project-${index}-slug`" v-model="project.slug" label="Slug" hint="Lowercase with hyphens. This is the page address: /projects/your-slug" @update:model-value="touch" />
      <AdminField :id="`project-${index}-summary`" v-model="project.summary" type="textarea" :rows="2" label="Summary" @update:model-value="touch" />
      <AdminField :id="`project-${index}-year`" v-model="project.year" label="Year" hint="Four digits, e.g. 2026." @update:model-value="touch" />
      <AdminField :id="`project-${index}-role`" v-model="project.role" label="Your role" @update:model-value="touch" />

      <div class="field">
        <label :for="`project-${index}-size`">Tile size on the home grid</label>
        <select :id="`project-${index}-size`" v-model="project.size" @change="touch">
          <option value="standard">Standard</option>
          <option value="wide">Wide (two columns)</option>
          <option value="tall">Tall (two rows)</option>
        </select>
      </div>

      <div class="field check">
        <input :id="`project-${index}-featured`" v-model="project.featured" type="checkbox" @change="touch" />
        <label :for="`project-${index}-featured`">Show on the home page</label>
      </div>

      <AdminField :id="`project-${index}-tags`" v-model="project.tags" label="Tags" hint="Separate with commas." @update:model-value="touch" />
      <AdminField :id="`project-${index}-cover`" v-model="project.cover.src" label="Cover image path" @update:model-value="touch" />
      <AdminField :id="`project-${index}-alt`" v-model="project.cover.alt" label="Cover image description" hint="Describe the image for someone who cannot see it." @update:model-value="touch" />
      <AdminField :id="`project-${index}-live`" v-model="project.links.live" type="url" label="Live site link (optional)" hint="Leave empty for none." @update:model-value="touch" />
      <AdminField :id="`project-${index}-repo`" v-model="project.links.repo" type="url" label="Repository link (optional)" hint="Leave empty for none." @update:model-value="touch" />
      <AdminField :id="`project-${index}-body`" v-model="project.body" type="textarea" :rows="16" label="Case study" hint="Markdown. Raw HTML is discarded by design." @update:model-value="touch" />
    </AdminListRow>

    <div class="actions">
      <button type="button" class="add-item" @click="add">Add project</button>
      <button type="submit" class="save" :disabled="saving">Save</button>
    </div>
  </form>
</template>

<style scoped>
.field { display: grid; gap: var(--space-1); margin-bottom: var(--space-4); }
.field.check { grid-template-columns: auto 1fr; align-items: center; gap: var(--space-2); }
label { font-size: 0.8rem; color: var(--text-muted); }
select { font: inherit; padding: 0.55rem 0.75rem; border-radius: var(--radius-sm); border: 1px solid var(--surface-border); background: var(--bg); color: var(--text); }
select:focus-visible, input[type='checkbox']:focus-visible { outline: 2px solid var(--accent-alt); outline-offset: 2px; }
.actions { display: flex; gap: var(--space-2); flex-wrap: wrap; }
.add-item { font: inherit; font-size: 0.85rem; background: none; border: 1px solid var(--surface-border); border-radius: 999px; padding: 0.35rem 0.9rem; color: var(--text); cursor: pointer; }
.save { font: inherit; padding: 0.6rem 1.2rem; border: none; border-radius: 999px; background: var(--accent); color: var(--text-on-accent); cursor: pointer; }
.save:disabled { opacity: 0.6; cursor: default; }
.save:focus-visible, .add-item:focus-visible { outline: 2px solid var(--accent-alt); outline-offset: 3px; }
</style>
