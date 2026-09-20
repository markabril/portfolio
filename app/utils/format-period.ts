const year = (value: string) => value.slice(0, 4)

export function formatPeriod(start: string, end: string | null): string {
  const from = year(start)
  if (end === null) return `${from} — Present`
  const to = year(end)
  return from === to ? from : `${from} — ${to}`
}
