// scripts/validate-content.ts — run with tsx, never bare node
import { readFile } from 'node:fs/promises'
import { portfolioSchema } from '../schema/portfolio'

const raw = await readFile(new URL('../portfolio.json', import.meta.url), 'utf8')

let parsed: unknown
try {
  parsed = JSON.parse(raw)
} catch (error) {
  console.error('portfolio.json is not valid JSON:', (error as Error).message)
  process.exit(1)
}

const result = portfolioSchema.safeParse(parsed)

if (!result.success) {
  console.error('\nportfolio.json failed validation:\n')
  for (const issue of result.error.issues) {
    console.error(`  ${issue.path.join('.') || '(root)'}: ${issue.message}`)
  }
  console.error('')
  process.exit(1)
}

console.log(`portfolio.json is valid — ${result.data.projects.length} projects.`)
