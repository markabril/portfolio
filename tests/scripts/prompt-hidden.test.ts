import { PassThrough } from 'node:stream'
import { describe, expect, it } from 'vitest'
import { promptHidden } from '../../scripts/prompt-hidden'

// readline only echoes keystrokes in terminal mode, so the test forces it on a
// pair of in-memory streams: the same code path a real TTY takes.
function fakeTerminal() {
  const input = new PassThrough() as PassThrough & { isTTY: boolean; setRawMode: (mode: boolean) => void }
  input.isTTY = true
  input.setRawMode = () => {}
  const output = new PassThrough()
  let written = ''
  output.on('data', (chunk) => (written += chunk.toString()))
  return { input, output, shown: () => written }
}

describe('promptHidden', () => {
  const PROMPT = 'Password: '

  it('returns what was typed but never echoes it', async () => {
    const { input, output, shown } = fakeTerminal()
    const pending = promptHidden(PROMPT, { input, output, terminal: true })
    input.write('hunter2-hunter2\r')

    expect(await pending).toBe('hunter2-hunter2')
    expect(shown()).toContain(PROMPT)
    expect(shown()).not.toContain('hunter2')
  })

  it('still hides the text when the line is edited and redrawn', async () => {
    const { input, output, shown } = fakeTerminal()
    const pending = promptHidden(PROMPT, { input, output, terminal: true })
    input.write('secretX\x7f') // backspace forces a full line refresh
    input.write('-tail\r')

    expect(await pending).toBe('secret-tail')
    expect(shown()).not.toContain('secret')
    // The label survives a redraw instead of being wiped.
    expect(shown().split(PROMPT).length - 1).toBeGreaterThanOrEqual(2)
  })

  it('works when input is piped rather than typed', async () => {
    const { input, output, shown } = fakeTerminal()
    const pending = promptHidden(PROMPT, { input, output, terminal: false })
    input.write('piped-password-value\n')

    expect(await pending).toBe('piped-password-value')
    expect(shown()).not.toContain('piped-password-value')
  })
})
