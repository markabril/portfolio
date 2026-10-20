// Reads one line from the terminal without echoing what is typed.
// The callback `node:readline` Interface, not readline/promises: only the
// former still exposes the `_writeToOutput` echo hook.
import { createInterface } from 'node:readline'

interface HiddenOptions {
  input?: NodeJS.ReadableStream
  output?: NodeJS.WritableStream
  /** Force terminal mode. Defaults to whether `input` is a TTY; tests set it. */
  terminal?: boolean
}

// `_writeToOutput` is the one method readline uses to echo keystrokes. It is
// undocumented, so it is typed locally rather than pretending it is public.
type Echoing = { _writeToOutput: (text: string) => void }

export async function promptHidden(question: string, options: HiddenOptions = {}): Promise<string> {
  const input = options.input ?? process.stdin
  const output = options.output ?? process.stdout
  const terminal = options.terminal ?? Boolean((input as NodeJS.ReadStream).isTTY)

  const rl = createInterface({ input, output, terminal })
  const echo = rl as unknown as Echoing
  const original = echo._writeToOutput.bind(rl)
  let muted = false

  // Once the question is on screen, swallow everything readline would echo.
  // A line refresh (backspace, arrow keys) re-renders prompt + typed text in one
  // write; show only the prompt part so the label survives and the text never appears.
  echo._writeToOutput = (text: string) => {
    if (!muted) original(text)
    else if (text.startsWith(question)) original(question)
  }

  try {
    const answer = new Promise<string>((resolve) => {
      rl.question(question, resolve)
      rl.once('close', () => resolve('')) // stdin ended with no answer
    })
    muted = true
    const typed = await answer
    // The Enter key's newline was swallowed too; end the line ourselves.
    muted = false
    if (terminal) original('\n')
    return typed
  } finally {
    echo._writeToOutput = original
    rl.close()
  }
}
