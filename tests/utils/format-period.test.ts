import { describe, expect, it } from 'vitest'
import { formatPeriod } from '~/utils/format-period'

describe('formatPeriod', () => {
  it('renders Present for a null end', () => {
    expect(formatPeriod('2022-01', null)).toBe('2022 — Present')
  })

  it('renders a closed range', () => {
    expect(formatPeriod('2019-06', '2021-12')).toBe('2019 — 2021')
  })

  it('collapses a same-year range to one year', () => {
    expect(formatPeriod('2020-01', '2020-09')).toBe('2020')
  })

  it('accepts bare years', () => {
    expect(formatPeriod('2014', '2018')).toBe('2014 — 2018')
  })
})
