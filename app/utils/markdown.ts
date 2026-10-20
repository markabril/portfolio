import type { Tokens } from 'marked'
import { Marked } from 'marked'

// Raw HTML is discarded, not sanitized — see the Task 10 plan note. Every HTML
// sanitizer (dompurify, isomorphic-dompurify) depends on jsdom, a full DOM
// implementation, which would have to be bundled into the server renderer for
// every page. (This was first decided because jsdom broke the Cloudflare
// Workers build; the project now runs on a Node server where it would work,
// but the cost above is still not worth paying here.) This content is
// author-controlled (the owner's own edits in the admin), so dropping raw HTML
// outright is an acceptable substitute for a full sanitizer under that threat
// model — but it is not the same guarantee, and the mechanism below is
// deliberately narrower than "sanitized": it (1) discards every raw HTML tag,
// block or inline, and (2) allowlists the URL scheme on links and images.
// `marked` does NOT sanitize URL schemes itself (that check was removed in
// v5), so a `javascript:`/`data:` URL written in ordinary Markdown link or
// image syntax — e.g. `[x](javascript:alert(1))` — is not raw HTML at all and
// would otherwise pass straight through untouched. Anything outside these two
// mechanisms (raw-tag stripping + scheme allowlisting) is NOT covered — this
// is not a general-purpose sanitizer and must not be described as one.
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

// Schemes/forms allowed on link and image destinations. Everything else
// (javascript:, data:, vbscript:, etc.) is rejected.
const SAFE_URL_PATTERN = /^(?:https?:|mailto:|#|\.{1,2}\/|\/(?!\/))/i

// Control-character code points to strip before testing a URL's scheme (see
// isSafeUrl). Listed as numeric code points rather than a regex literal so
// this file contains no raw control bytes.
function isControlCodePoint(code: number): boolean {
  return code <= 0x1f || code === 0x7f
}

function isSafeUrl(href: string | null | undefined): boolean {
  if (!href) return false
  // Strip control characters (e.g. an embedded newline/tab used to smuggle a
  // scheme past a naive check, like "java\nscript:") and trim surrounding
  // whitespace before testing the scheme.
  const normalized = Array.from(href)
    .filter(ch => !isControlCodePoint(ch.codePointAt(0) ?? 0))
    .join('')
    .trim()
  if (!normalized) return false
  return SAFE_URL_PATTERN.test(normalized)
}

marked.use({
  renderer: {
    html: () => '',
    // Reject unsafe URL schemes on links; render the label as plain text
    // (matching marked's own fallback shape when it deems an href invalid)
    // instead of a clickable anchor. Returning `false` for a safe URL defers
    // to marked's default `link` renderer, which handles escaping.
    link(token: Tokens.Link) {
      if (isSafeUrl(token.href)) return false
      return token.autolink ? token.text : this.parser.parseInline(token.tokens)
    },
    // Reject unsafe URL schemes on images by dropping the image entirely.
    // Returning `false` for a safe URL defers to marked's default `image`
    // renderer.
    image(token: Tokens.Image) {
      if (isSafeUrl(token.href)) return false
      return ''
    },
  },
})

export function renderMarkdown(source: string): string {
  if (!source) return ''
  return marked.parse(source, { async: false }) as string
}
