import { describe, expect, it } from 'vitest'
import { renderMarkdown } from '~/utils/markdown'

describe('renderMarkdown', () => {
  it('renders headings and paragraphs', () => {
    const html = renderMarkdown('## Problem\n\nIt was slow.')
    expect(html).toContain('<h2>Problem</h2>')
    expect(html).toContain('<p>It was slow.</p>')
  })

  it('renders lists', () => {
    expect(renderMarkdown('- one\n- two')).toContain('<li>one</li>')
  })

  it('drops raw html blocks', () => {
    expect(renderMarkdown('<script>alert(1)</script>')).not.toContain('<script>')
  })

  it('escapes inline html', () => {
    expect(renderMarkdown('text <img src=x onerror=alert(1)>')).not.toContain('onerror=')
  })

  it('returns an empty string for empty input', () => {
    expect(renderMarkdown('')).toBe('')
  })
})
