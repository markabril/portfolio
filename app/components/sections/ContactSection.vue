<script setup lang="ts">
import type { ContactConfig, Social } from '~~/schema/portfolio'
import { onMounted, ref } from 'vue'

const props = defineProps<{ contact: ContactConfig; socials: Social[] }>()

// 'invalid' (400 — the visitor's own input the server-side schema
// rejected, actionable by them) is kept distinct from 'error' (5xx — an
// outage on our end, not something re-checking the fields will fix). See
// Task 19 audit, addendum item 5.
const form = ref({ name: '', email: '', message: '', company: '' })
const status = ref<'idle' | 'sending' | 'sent' | 'invalid' | 'error'>('idle')
const startedAt = ref(0)

const root = ref<HTMLElement | null>(null)
useReveal(root)

onMounted(() => { startedAt.value = Date.now() })

async function submit() {
  if (status.value === 'sending') return
  status.value = 'sending'
  try {
    await $fetch('/api/contact', {
      method: 'POST',
      body: { ...form.value, startedAt: startedAt.value },
    })
    status.value = 'sent'
    form.value = { name: '', email: '', message: '', company: '' }
  } catch (error) {
    // The draft is deliberately preserved either way so nothing typed is
    // lost. `$fetch` (ofetch) surfaces the response status as
    // `.statusCode` on the thrown error.
    const statusCode = (error as { statusCode?: number } | null)?.statusCode
    status.value = statusCode === 400 ? 'invalid' : 'error'
  }
}
</script>

<template>
  <section id="contact" ref="root" class="section">
    <div class="container">
      <p class="section-label">{{ contact.heading }}</p>

      <div class="layout">
        <div data-reveal class="intro">
          <p class="body">{{ contact.body }}</p>
          <a class="email" :href="`mailto:${contact.email}`">{{ contact.email }}</a>
          <div class="socials">
            <a
              v-for="social in socials"
              :key="social.url"
              :href="social.url"
              target="_blank"
              rel="noopener noreferrer"
            >{{ social.label }}<span class="visually-hidden"> (opens in a new tab)</span></a>
          </div>
        </div>

        <GlassCard data-reveal>
          <form @submit.prevent="submit">
            <div class="field">
              <label for="contact-name">Name</label>
              <input
                id="contact-name"
                v-model="form.name"
                name="name"
                type="text"
                minlength="2"
                maxlength="80"
                required
              />
            </div>

            <div class="field">
              <label for="contact-email">Email</label>
              <input
                id="contact-email"
                v-model="form.email"
                name="email"
                type="email"
                maxlength="254"
                required
              />
            </div>

            <div class="field">
              <label for="contact-message">Message</label>
              <textarea
                id="contact-message"
                v-model="form.message"
                name="message"
                rows="5"
                minlength="20"
                maxlength="2000"
                aria-describedby="contact-message-hint"
                required
              />
              <p id="contact-message-hint" class="hint">At least 20 characters</p>
            </div>

            <!-- Honeypot: offscreen, unfocusable, invisible to screen readers. -->
            <div class="honeypot" aria-hidden="true">
              <label for="contact-company">Company</label>
              <input
                id="contact-company"
                v-model="form.company"
                name="company"
                type="text"
                tabindex="-1"
                autocomplete="off"
                aria-hidden="true"
              />
            </div>

            <button type="submit" :disabled="status === 'sending'">
              {{ status === 'sending' ? 'Sending…' : 'Send message' }}
            </button>

            <p class="status" aria-live="polite">
              <span v-if="status === 'sent'" class="ok">{{ contact.successMessage }}</span>
              <span v-else-if="status === 'invalid'" class="bad">
                Please check the fields above and try again.
              </span>
              <span v-else-if="status === 'error'" class="bad">
                Your message could not be sent. Email me directly at
                <a :href="`mailto:${contact.email}`">{{ contact.email }}</a>.
              </span>
            </p>
          </form>
        </GlassCard>
      </div>
    </div>
  </section>
</template>

<style scoped>
.layout { display: grid; grid-template-columns: 1fr 1.2fr; gap: var(--space-8); align-items: start; }

.body { color: var(--text-muted); max-width: 38ch; }
.email { font-size: 1.1rem; display: inline-block; margin: var(--space-4) 0; }
.socials { display: flex; gap: var(--space-4); }
.socials a { font-size: 0.85rem; color: var(--text-muted); }

.field { display: grid; gap: var(--space-2); margin-bottom: var(--space-4); }
label { font-size: 0.8rem; color: var(--text-muted); }
.hint { font-size: 0.75rem; color: var(--text-faint); margin: 0; }

input, textarea {
  font: inherit;
  font-size: 0.9rem;
  color: var(--text);
  background: rgba(0, 0, 0, 0.25);
  border: 1px solid var(--surface-border);
  border-radius: var(--radius);
  padding: var(--space-3);
  width: 100%;
  resize: vertical;
}

button {
  font: inherit;
  font-size: 0.9rem;
  background: var(--accent);
  color: var(--text-on-accent);
  border: none;
  border-radius: 999px;
  padding: 0.7rem 1.5rem;
  cursor: pointer;
  transition: transform 0.2s ease, opacity 0.2s ease;
}
button:hover:not(:disabled) { transform: translateY(-2px); }
button:disabled { opacity: 0.6; cursor: default; }

.status { font-size: 0.85rem; margin: var(--space-4) 0 0; min-height: 1.2rem; }
.ok { color: #6ee7b7; }
.bad { color: #fca5a5; }

/* Offscreen rather than display:none — some bots skip hidden fields. */
.honeypot {
  position: absolute;
  left: -9999px;
  width: 1px;
  height: 1px;
  overflow: hidden;
}

@media (max-width: 860px) {
  .layout { grid-template-columns: 1fr; }
}
</style>
