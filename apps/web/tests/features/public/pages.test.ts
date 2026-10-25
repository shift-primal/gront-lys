import { describe, expect, it } from 'vitest'
import { publicHead } from '#/features/public/head'
import { operator } from '#/features/public/operator'
import {
  dpaVersion,
  indexablePaths,
  isIndexable,
  legalText,
  legalUpdatedOn,
  robotsTxt,
  sitemapXml,
} from '#/features/public/pages'
import { productTerms } from '#/features/public/terms'

const origin = 'https://grontlys.example.no'
const ready = { text: 'final', contact: true } as const

describe('isIndexable (spec 0027, AC-8)', () => {
  it('indexes nothing outside production', () => {
    expect(isIndexable('/', 'staging', ready)).toBe(false)
    expect(isIndexable('/personvern', 'development', ready)).toBe(false)
  })

  it('keeps draft legal pages out', () => {
    const draft = { text: 'draft', contact: true } as const
    expect(isIndexable('/', 'production', draft)).toBe(true)
    expect(isIndexable('/personvern', 'production', draft)).toBe(false)
    expect(indexablePaths('production', draft)).toEqual(['/'])
  })

  it('keeps the landing page out until it names the contact email', () => {
    expect(
      isIndexable('/', 'production', { text: 'final', contact: false }),
    ).toBe(false)
  })

  it('indexes every public page once the text is final and the contact set', () => {
    expect(indexablePaths('production', ready)).toEqual([
      '/',
      '/personvern',
      '/vilkar',
      '/databehandleravtale',
    ])
  })
})

describe('legalText (spec 0027, AC-7)', () => {
  it('turns final only once no fact on the legal pages is a "Mangler" box', () => {
    const unset = Object.entries({
      ...operator,
      ...productTerms,
      legalUpdatedOn,
      dpaVersion,
    })
      .filter(([, value]) => value === undefined)
      .map(([name]) => name)
    expect(legalText === 'final' ? unset : []).toEqual([])
  })
})

describe('publicHead (spec 0027, AC-8, AC-9)', () => {
  const robots = (environment: string) =>
    publicHead({
      path: '/',
      page: 'Forsiden',
      description: 'En beskrivelse.',
      config: { environment, origin },
    }).meta.filter((tag) => 'name' in tag && tag.name === 'robots')

  it('never overrides the root noindex outside production', () => {
    expect(robots('staging')).toEqual([])
  })

  it('writes absolute URLs on the configured origin and the page title', () => {
    const head = publicHead({
      path: '/vilkar',
      page: 'Vilkår for bruk',
      description: 'En beskrivelse.',
      config: { environment: 'production', origin },
    })
    expect(head.links).toEqual([{ rel: 'canonical', href: `${origin}/vilkar` }])
    expect(head.meta).toContainEqual({
      property: 'og:image',
      content: `${origin}/social-card.png`,
    })
    expect(head.meta).toContainEqual({ title: 'Vilkår for bruk – Grønt Lys' })
  })
})

describe('robotsTxt', () => {
  it('names the sitemap in production and keeps crawlers off the API', () => {
    const text = robotsTxt('production', origin)
    expect(text).toContain('Allow: /\n')
    expect(text).toContain('Disallow: /api/\n')
    expect(text).toContain(`Sitemap: ${origin}/sitemap.xml`)
  })

  it('turns every crawler away elsewhere', () => {
    expect(robotsTxt('staging', origin)).toBe('User-agent: *\nDisallow: /\n')
  })
})

describe('sitemapXml', () => {
  it('lists the given pages as absolute URLs', () => {
    const xml = sitemapXml(origin, ['/', '/vilkar'])
    expect(xml).toContain(`<loc>${origin}/</loc>`)
    expect(xml).toContain(`<loc>${origin}/vilkar</loc>`)
    expect(xml.match(/<url>/g)).toHaveLength(2)
  })

  it('is a valid empty urlset with no pages', () => {
    expect(sitemapXml(origin, [])).toContain(
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n</urlset>',
    )
  })
})
