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

  it('drops raw html blocks entirely rather than escaping them', () => {
    const html = renderMarkdown('<script>alert(1)</script>')
    expect(html).not.toContain('<script>')
    // An escaping-only renderer would leave "&lt;script&gt;" behind, which is
    // safe but not what this mechanism claims to do. Assert it is gone.
    expect(html).not.toContain('script')
  })

  it('rejects javascript: urls in markdown link syntax', () => {
    const html = renderMarkdown('[click me](javascript:alert(1))')
    expect(html).not.toContain('javascript:')
    expect(html).toContain('click me')
  })

  it('rejects javascript: urls in markdown image syntax', () => {
    expect(renderMarkdown('![alt](javascript:alert(1))')).not.toContain('javascript:')
  })

  it('rejects data: urls', () => {
    expect(renderMarkdown('[x](data:text/html,<script>alert(1)</script>)')).not.toContain('data:')
  })

  it('keeps ordinary links working', () => {
    const html = renderMarkdown('[site](https://example.com) and [anchor](#work)')
    expect(html).toContain('href="https://example.com"')
    expect(html).toContain('href="#work"')
  })

  it('drops inline html tags', () => {
    expect(renderMarkdown('text <img src=x onerror=alert(1)>')).not.toContain('onerror=')
  })

  it('returns an empty string for empty input', () => {
    expect(renderMarkdown('')).toBe('')
  })
})
