import type { Portfolio } from '~~/schema/portfolio'

export interface NavSection {
  id: string
  label: string
}

/**
 * Nav is derived from content, never hand-maintained in JSON. Each condition
 * mirrors what the matching section actually renders: ProjectsGrid shows an
 * "All work" tile even when nothing is featured, and TimelineSection shows
 * education on its own when there is no experience.
 */
export function navSections(portfolio: Portfolio): NavSection[] {
  return [
    { id: 'about', label: 'About', show: Boolean(portfolio.about.body) },
    { id: 'work', label: 'Work', show: portfolio.projects.length > 0 },
    { id: 'stack', label: 'Stack', show: portfolio.skills.groups.length > 0 },
    {
      id: 'experience',
      label: 'Experience',
      show:
        portfolio.experience.length > 0 ||
        portfolio.education.length > 0 ||
        portfolio.certifications.length > 0,
    },
    { id: 'contact', label: 'Contact', show: true },
  ]
    .filter((section) => section.show)
    .map(({ id, label }) => ({ id, label }))
}
