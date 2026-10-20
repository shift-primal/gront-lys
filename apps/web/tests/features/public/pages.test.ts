import { describe, expect, it } from 'vitest'
import {
  indexablePaths,
  isIndexable,
  robotsTxt,
  sitemapXml,
} from '#/features/public/pages'

const origin = 'https://grontlys.example.no'

describe('isIndexable (spec 0027, AC-8)', () => {
  it('indexes nothing outside production', () => {
    expect(isIndexable('/', 'staging', 'final')).toBe(false)
    expect(isIndexable('/personvern', 'development', 'final')).toBe(false)
  })

  it('indexes the landing page and keeps draft legal pages out', () => {
    expect(isIndexable('/', 'production', 'draft')).toBe(true)
    expect(isIndexable('/personvern', 'production', 'draft')).toBe(false)
    expect(indexablePaths('production', 'draft')).toEqual(['/'])
  })

  it('indexes every public page once the legal text is final', () => {
    expect(indexablePaths('production', 'final')).toEqual([
      '/',
      '/personvern',
      '/vilkar',
      '/databehandleravtale',
    ])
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
