<script setup lang="ts">
import { ref } from 'vue'

definePageMeta({ layout: 'admin' })
useSeoMeta({ title: 'Admin sign in', robots: 'noindex, nofollow' })

const password = ref('')
type Status = 'idle' | 'sending' | 'error' | 'locked' | 'unconfigured' | 'failed' | 'navfailed'
const status = ref<Status>('idle')

async function submit() {
  if (status.value === 'sending') return
  status.value = 'sending'

  // Only the request is inside this try: a failure here is a failed sign-in.
  // Navigation is deliberately outside it, so it can never be reported as a
  // credential problem.
  try {
    await $fetch('/api/admin/login', { method: 'POST', body: { password: password.value } })
  } catch (error) {
    // $fetch errors carry the status on `statusCode` (and `status` in newer ofetch).
    // No status at all means the request never got an answer (network failure).
    const e = error as { statusCode?: number; status?: number } | null
    const code = e?.statusCode ?? e?.status
    // Only a 401 means "wrong password". Telling the owner their password is
    // wrong while the server is down makes them retry and lock themselves out.
    status.value =
      code === 401 ? 'error' : code === 429 ? 'locked' : code === 503 ? 'unconfigured' : 'failed'
    return
  }

  password.value = ''
  // The session cookie is HttpOnly, so the page cannot check it. Success is
  // simply "the server answered 200"; the server decides everything after.
  // Stay in 'sending' (button disabled) until navigation has finished.
  try {
    await navigateTo('/admin')
    status.value = 'idle'
  } catch {
    status.value = 'navfailed'
  }
}
</script>

<template>
  <main id="main" tabindex="-1" class="wrap">
    <form class="card" novalidate @submit.prevent="submit">
      <h1 class="title">Sign in</h1>

      <label for="admin-password">Password</label>
      <input
        id="admin-password"
        v-model="password"
        type="password"
        autocomplete="current-password"
        required
      />

      <button type="submit" :disabled="status === 'sending'">
        {{ status === 'sending' ? 'Signing in…' : 'Sign in' }}
      </button>

      <p class="status" aria-live="polite">
        <span v-if="status === 'error'" class="bad">That password was not correct.</span>
        <span v-else-if="status === 'locked'" class="bad">
          Too many attempts. Try again in 15 minutes.
        </span>
        <span v-else-if="status === 'unconfigured'" class="bad">
          The admin password is not configured on this server.
        </span>
        <span v-else-if="status === 'failed'" class="bad">
          Sign in failed. The server may be unavailable.
        </span>
        <span v-else-if="status === 'navfailed'" class="bad">
          Sign in succeeded, but the page could not be opened. Try /admin.
        </span>
      </p>
    </form>
  </main>
</template>

<style scoped>
.wrap { display: grid; place-items: center; min-height: 100vh; padding: var(--space-6); }
.card {
  width: min(380px, 100%);
  display: grid;
  gap: var(--space-3);
  padding: var(--space-8);
  border: 1px solid var(--surface-border);
  border-radius: var(--radius-lg);
  background: var(--surface);
}
.title { font-size: 1.4rem; margin-bottom: var(--space-2); }
label { font-size: 0.8rem; color: var(--text-muted); }
input {
  font: inherit;
  padding: 0.6rem 0.8rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--surface-border);
  background: var(--bg);
  color: var(--text);
}
button {
  font: inherit;
  margin-top: var(--space-2);
  padding: 0.65rem 1rem;
  border: none;
  border-radius: 999px;
  background: var(--accent);
  color: var(--text-on-accent);
  cursor: pointer;
}
button:disabled { opacity: 0.6; cursor: default; }
/* A visible keyboard focus ring, not only the global fallback: inputs and the
   pill button each keep their own radius so the ring hugs the control. */
input:focus-visible,
button:focus-visible {
  outline: 2px solid var(--accent-alt);
  outline-offset: 3px;
}
.status { min-height: 1.2rem; font-size: 0.85rem; margin: 0; }
.bad { color: #fca5a5; }
</style>
