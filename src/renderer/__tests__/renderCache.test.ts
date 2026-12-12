import { describe, it, expect, beforeEach, vi } from 'vitest'
import { clearStaticLayerCache, drawCachedStaticLayer, getStaticLayerCacheSize } from '../renderCache'
import { clearTextLayoutCache, fitFontSizeCached, getTextLayoutCacheSize } from '../textLayout'

describe('renderCache & textLayout memoization', () => {
  beforeEach(() => {
    clearStaticLayerCache()
    clearTextLayoutCache()
  })

  it('gracefully falls back to false when OffscreenCanvas/document are unavailable', () => {
    const mockCtx = { drawImage: vi.fn() } as unknown as CanvasRenderingContext2D
    const drawn = drawCachedStaticLayer(mockCtx, 'test-key', 1080, 1920, () => {})
    expect(drawn).toBe(false)
    expect(getStaticLayerCacheSize()).toBe(0)
  })

  it('memoizes fitFontSizeCached results across repeated frame calls', () => {
    const measure = vi.fn((s: string, sz: number) => s.length * sz * 0.5)
    const key = '2:255|ar|72|400x300'

    const first = fitFontSizeCached(
      key,
      'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ',
      400,
      300,
      72,
      measure,
      1.6,
      24,
    )
    const callsAfterFirst = measure.mock.calls.length

    const second = fitFontSizeCached(
      key,
      'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ',
      400,
      300,
      72,
      measure,
      1.6,
      24,
    )

    expect(second).toEqual(first)
    expect(measure.mock.calls.length).toBe(callsAfterFirst)
    expect(getTextLayoutCacheSize()).toBe(1)
  })
})
