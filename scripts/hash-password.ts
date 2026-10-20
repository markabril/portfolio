// scripts/hash-password.ts — run with tsx: npm run admin:hash
// Type the password at the prompt (it is not echoed). Do not pipe it in from
// the shell: `echo 'pw' | ...` would put the password in your shell history.
import { hashPassword } from '../server/lib/password'
import { promptHidden } from './prompt-hidden'

const password = await promptHidden('New admin password (input hidden): ')

if (password.length < 12) {
  console.error('\nRefusing: use at least 12 characters. This password guards your whole site.\n')
  process.exit(1)
}

console.log('\nAdd this to your server environment:\n')
console.log(`NUXT_ADMIN_PASSWORD_HASH=${await hashPassword(password)}\n`)
console.log('The value contains $ characters. If your loader expands variables (shell export,')
console.log('docker compose), single-quote it there; the line above is exactly what to store.\n')
