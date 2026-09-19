import { Marked } from 'marked'

// Raw HTML is discarded, not sanitized — see the Task 10 plan note. Every HTML
// sanitizer (dompurify, isomorphic-dompurify) depends on jsdom, which breaks
// the Cloudflare Workers build this project targets. This content is
// author-controlled (the owner's own portfolio.json), so dropping raw HTML
// outright gives the same safety guarantee with zero dependencies.
//
// marked tokenizes ALL raw HTML — a block like `<script>...</script>` via the
// block-level `html` tokenizer, and an inline tag like `<img onerror=...>`
// via the inline `tag` tokenizer (marked tries `tag()` before falling back to
// `inlineText()`, so a bare tag is always caught here first). Both token
// kinds share one type, "html", and the parser renders every "html" token
// (block or inline) through the SAME `renderer.html()` method. Overriding
// just that one hook to return an empty string is therefore sufficient to
// discard raw HTML in both positions — there is no separate inline-HTML
// render path to plug.
const marked = new Marked({ gfm: true, breaks: false })

marked.use({
  renderer: {
    html: () => '',
  },
})

export function renderMarkdown(source: string): string {
  if (!source) return ''
  return marked.parse(source, { async: false }) as string
}
