<script setup lang="ts">
import type { Portfolio } from '~~/schema/portfolio'

type Skills = Portfolio['skills']
type Group = Skills['groups'][number]

const props = defineProps<{ model: Skills; saving?: boolean }>()
const emit = defineEmits<{ save: [Skills]; change: [] }>()

const { draft, snapshot } = useSectionDraft(() => props.model)
const touch = () => emit('change')

const LEVELS = [
  { value: 'core', text: 'Core' },
  { value: 'working', text: 'Working' },
  { value: 'familiar', text: 'Familiar' },
] as const

function addGroup() {
  draft.value.groups.push({ name: '', items: [] })
  touch()
}
function removeGroup(g: number) {
  draft.value.groups.splice(g, 1)
  touch()
}
function moveGroup(g: number, by: number) {
  if (moveItem(draft.value.groups, g, by)) touch()
}

// Skills are addressed through their group OBJECT, not an index captured at
// render time, so a group that has since moved cannot send the edit elsewhere.
function addSkill(group: Group) {
  group.items.push({ name: '', icon: '', level: 'working' })
  touch()
}
function removeSkill(group: Group, s: number) {
  group.items.splice(s, 1)
  touch()
}
function moveSkill(group: Group, s: number, by: number) {
  if (moveItem(group.items, s, by)) touch()
}

function onSubmit() {
  if (props.saving) return
  emit('save', snapshot())
}
</script>

<template>
  <form novalidate @submit.prevent="onSubmit">
    <AdminListRow
      v-for="(group, g) in draft.groups"
      :key="rowKey(group)"
      class="group-row"
      :index="g"
      :count="draft.groups.length"
      :title="group.name"
      @remove="removeGroup(g)"
      @up="moveGroup(g, -1)"
      @down="moveGroup(g, 1)"
    >
      <AdminField :id="`skills-group-${g}-name`" v-model="group.name" label="Group name" @update:model-value="touch" />

      <AdminListRow
        v-for="(skill, s) in group.items"
        :key="rowKey(skill)"
        class="skill-row"
        :index="s"
        :count="group.items.length"
        :title="skill.name"
        @remove="removeSkill(group, s)"
        @up="moveSkill(group, s, -1)"
        @down="moveSkill(group, s, 1)"
      >
        <AdminField :id="`skills-group-${g}-item-${s}-name`" v-model="skill.name" label="Skill name" @update:model-value="touch" />
        <AdminField :id="`skills-group-${g}-item-${s}-icon`" v-model="skill.icon" label="Icon" hint="e.g. simple-icons:vuedotjs" @update:model-value="touch" />
        <div class="field">
          <label :for="`skills-group-${g}-item-${s}-level`">Level</label>
          <select :id="`skills-group-${g}-item-${s}-level`" v-model="skill.level" @change="touch">
            <option v-for="l in LEVELS" :key="l.value" :value="l.value">{{ l.text }}</option>
          </select>
        </div>
      </AdminListRow>

      <button type="button" class="add-skill" @click="addSkill(group)">Add skill</button>
    </AdminListRow>

    <div class="actions">
      <button type="button" class="add-item add-group" @click="addGroup">Add group</button>
      <button type="submit" class="save" :disabled="saving">Save</button>
    </div>
  </form>
</template>

<style scoped>
.field { display: grid; gap: var(--space-1); margin-bottom: var(--space-4); }
label { font-size: 0.8rem; color: var(--text-muted); }
select { font: inherit; padding: 0.55rem 0.75rem; border-radius: var(--radius-sm); border: 1px solid var(--surface-border); background: var(--bg); color: var(--text); }
select:focus-visible { outline: 2px solid var(--accent-alt); outline-offset: 2px; }
.actions { display: flex; gap: var(--space-2); flex-wrap: wrap; }
.add-item, .add-skill { font: inherit; font-size: 0.85rem; background: none; border: 1px solid var(--surface-border); border-radius: 999px; padding: 0.35rem 0.9rem; color: var(--text); cursor: pointer; }
.save { font: inherit; padding: 0.6rem 1.2rem; border: none; border-radius: 999px; background: var(--accent); color: var(--text-on-accent); cursor: pointer; }
.save:disabled { opacity: 0.6; cursor: default; }
.save:focus-visible, .add-item:focus-visible, .add-skill:focus-visible { outline: 2px solid var(--accent-alt); outline-offset: 3px; }
</style>
