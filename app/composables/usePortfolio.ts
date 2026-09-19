import raw from '~~/portfolio.json'
import { portfolioSchema, type Portfolio } from '~~/schema/portfolio'

let cached: Portfolio | null = null

export function usePortfolio(): Portfolio {
  if (!cached) cached = portfolioSchema.parse(raw)
  return cached
}
