import { describe, expect, it } from 'vitest'
import { assetBases, diffResponses, normalizeHtml, normalizeSetCookie, type Snapshot } from './compare'

const base: Snapshot = {
  status: 200,
  body: '{"success":true}',
  contentType: 'application/json',
  cacheControl: 'public, max-age=300',
  location: null,
  setCookies: [],
}

describe('normalizeSetCookie', () => {
  it('keeps name and value, sorts attributes, lowercases attribute names, keeps values', () => {
    expect(normalizeSetCookie('sb=abc; Path=/; HttpOnly; SameSite=Lax; Max-Age=400')).toBe(
      'sb=abc; httponly; max-age=400; path=/; samesite=Lax',
    )
  })
})

describe('normalizeHtml', () => {
  it('drops scripts, link tags and comments, keeps markup and text', () => {
    const html =
      '<head><script class="$tsr">self.$R=[1]</script><link href="/assets/a-BSgxR_Fv.css"></head><body><!--$--><main>Hi</main><!--/$--></body>'
    expect(normalizeHtml(html)).toBe('<head></head><body><main>Hi</main></body>')
  })
})

describe('assetBases', () => {
  it('lists the directories hashed assets load from', () => {
    const html =
      '<link href="/assets/styles-BSgxR_Fv.css"><script src="/assets/index-Dkp_3Vfm.js"></script>'
    expect(assetBases(html)).toEqual(['/assets'])
  })

  it('shows a moved asset prefix as a different base', () => {
    expect(assetBases('<script src="/_build/index-Dkp_3Vfm.js"></script>')).not.toEqual(
      assetBases('<script src="/assets/index-Dkp_3Vfm.js"></script>'),
    )
  })
})

describe('diffResponses', () => {
  it('returns nothing for identical snapshots', () => {
    expect(diffResponses(base, { ...base })).toEqual([])
  })

  it('names every frozen field that differs', () => {
    const other: Snapshot = {
      status: 404,
      body: 'x',
      contentType: 'text/html',
      cacheControl: null,
      location: '/y',
      setCookies: ['a=1; path=/'],
    }
    expect(diffResponses(base, other).map((d) => d.field)).toEqual([
      'status',
      'body',
      'content-type',
      'cache-control',
      'location',
      'set-cookie',
    ])
  })

  it('compares html bodies structurally', () => {
    const html = (hash: string, state: string) => ({
      ...base,
      contentType: 'text/html; charset=utf-8',
      body: `<script>${state}</script><link href="/assets/a-${hash}.css">`,
    })
    expect(diffResponses(html('BSgxR_Fv', '1'), html('Zz09_abc', '2'))).toEqual([])
  })

  it('reports a moved asset prefix', () => {
    const html = (dir: string) => ({
      ...base,
      contentType: 'text/html; charset=utf-8',
      body: `<body><script src="${dir}/index-Dkp_3Vfm.js"></script></body>`,
    })
    expect(diffResponses(html('/assets'), html('/_build')).map((d) => d.field)).toEqual([
      'asset-bases',
    ])
  })
})
